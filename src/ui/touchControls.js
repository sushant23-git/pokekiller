// Multi-touch Smartphone FPS Controls for POKEKILLER
// Automatically activates ONLY on touch / mobile devices (desktop layout & controls remain 100% unchanged).
// Supports simultaneous left-thumb virtual joystick movement, right-side touch aiming,
// and ergonomic right-thumb action buttons (FIRE, ORB, ADS, JUMP, DASH, RELOAD, NOVA, USE).

import { clamp } from '../core/math.js';

export function isMobileDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
  const smallTouch = (navigator.maxTouchPoints > 0) && window.innerWidth <= 1024;
  return Boolean(coarse || smallTouch);
}

export class TouchControls {
  constructor(callbacks) {
    this.cb = callbacks; // { onFireStart, onFireEnd, onOrb, onJump, onDash, onReload, onNova, onUse, onPause, onLook }
    this.enabled = false;
    this.moveX = 0;
    this.moveZ = 0;
    this.sprinting = false;
    this.firing = false;
    this.ads = false;

    this.joyTouchId = null;
    this.joyOriginX = 0;
    this.joyOriginY = 0;
    this.joyRadius = 54;

    this.lookTouchId = null;
    this.lookLastX = 0;
    this.lookLastY = 0;

    this.root = document.querySelector('#touch-ui');
    this.joyZone = document.querySelector('#touch-joy-zone');
    this.joyBase = document.querySelector('#touch-joy-base');
    this.joyKnob = document.querySelector('#touch-joy-knob');
    this.lookZone = document.querySelector('#touch-look-zone');

    this._syncMode();
    window.addEventListener('resize', () => this._syncMode());
    document.addEventListener('fullscreenchange', () => this._syncFullscreenBtn());
    document.addEventListener('webkitfullscreenchange', () => this._syncFullscreenBtn());
    this._bindEvents();
  }

  _syncFullscreenBtn() {
    const el = document.querySelector('#t-fs');
    if (!el) return;
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    el.textContent = isFs ? 'EXIT FS' : 'FULL';
  }

  async enterFullscreen() {
    if (!this.enabled) return false;
    const root = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) return true;
    try {
      if (root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: 'hide' });
      } else if (root.webkitRequestFullscreen) {
        root.webkitRequestFullscreen();
      }
      // Lock landscape orientation when supported (Android Chrome/Edge)
      try { await screen.orientation?.lock?.('landscape'); } catch {}
      this._syncFullscreenBtn();
      return true;
    } catch {
      return false;
    }
  }

  async toggleFullscreen() {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch {}
      try { screen.orientation?.unlock?.(); } catch {}
      this._syncFullscreenBtn();
    } else {
      await this.enterFullscreen();
    }
  }

  _syncMode() {
    this.enabled = isMobileDevice();
    document.body.classList.toggle('is-mobile', this.enabled);
  }

  resetState() {
    this.moveX = 0;
    this.moveZ = 0;
    this.sprinting = false;
    this.firing = false;
    this.joyTouchId = null;
    this.lookTouchId = null;
    if (this.joyKnob) this.joyKnob.style.transform = 'translate(-50%, -50%)';
    if (this.joyBase) this.joyBase.classList.remove('active');
    document.querySelector('#t-fire')?.classList.remove('pressed');
    this.cb?.onFireEnd?.();
  }

  setAdsUI(active) {
    this.ads = active;
    document.querySelector('#t-ads')?.classList.toggle('active', active);
  }

  setNovaReady(ready) {
    document.querySelector('#t-nova')?.classList.toggle('ready', ready);
  }

  setUseVisible(visible) {
    document.querySelector('#t-use')?.classList.toggle('hidden', !visible);
  }

  _bindEvents() {
    // 1. Dynamic Left-Thumb Virtual Joystick
    if (this.joyZone) {
      this.joyZone.addEventListener('touchstart', (e) => {
        if (!this.enabled || this.joyTouchId !== null) return;
        e.preventDefault();
        const t = e.changedTouches[0];
        this.joyTouchId = t.identifier;
        const rect = this.joyZone.getBoundingClientRect();
        this.joyOriginX = rect.left + rect.width * 0.5;
        this.joyOriginY = rect.top + rect.height * 0.5;
        if (this.joyBase) this.joyBase.classList.add('active');
        // Immediately respond to where thumb landed inside the circular pad
        const dx0 = t.clientX - this.joyOriginX;
        const dy0 = t.clientY - this.joyOriginY;
        const d0 = Math.hypot(dx0, dy0);
        const c0 = Math.min(d0, this.joyRadius);
        const a0 = Math.atan2(dy0, dx0);
        const kx0 = Math.cos(a0) * c0;
        const ky0 = Math.sin(a0) * c0;
        if (this.joyKnob) {
          this.joyKnob.style.transform = `translate(calc(-50% + ${kx0}px), calc(-50% + ${ky0}px))`;
        }
        this.moveX = kx0 / this.joyRadius;
        this.moveZ = -ky0 / this.joyRadius;
        this.sprinting = (d0 / this.joyRadius) > 0.82 && this.moveZ > 0.35;
      }, { passive: false });

      this.joyZone.addEventListener('touchmove', (e) => {
        if (this.joyTouchId === null) return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier !== this.joyTouchId) continue;
          const dx = t.clientX - this.joyOriginX;
          const dy = t.clientY - this.joyOriginY;
          const dist = Math.hypot(dx, dy);
          const clamped = Math.min(dist, this.joyRadius);
          const ang = Math.atan2(dy, dx);
          const kx = Math.cos(ang) * clamped;
          const ky = Math.sin(ang) * clamped;
          if (this.joyKnob) {
            this.joyKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
          }
          const nx = kx / this.joyRadius;
          const ny = ky / this.joyRadius;
          this.moveX = nx;
          this.moveZ = -ny; // up on screen = forward (+1)
          this.sprinting = (dist / this.joyRadius) > 0.82 && this.moveZ > 0.35;
        }
      }, { passive: false });

      const endJoy = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier !== this.joyTouchId) continue;
          this.joyTouchId = null;
          this.moveX = 0;
          this.moveZ = 0;
          this.sprinting = false;
          if (this.joyKnob) this.joyKnob.style.transform = 'translate(-50%, -50%)';
          if (this.joyBase) this.joyBase.classList.remove('active');
        }
      };
      this.joyZone.addEventListener('touchend', endJoy, { passive: false });
      this.joyZone.addEventListener('touchcancel', endJoy, { passive: false });
    }

    // 2. Right-Half Smooth Touch Look Pad
    if (this.lookZone) {
      this.lookZone.addEventListener('touchstart', (e) => {
        if (!this.enabled || this.lookTouchId !== null) return;
        e.preventDefault();
        const t = e.changedTouches[0];
        this.lookTouchId = t.identifier;
        this.lookLastX = t.clientX;
        this.lookLastY = t.clientY;
      }, { passive: false });

      this.lookZone.addEventListener('touchmove', (e) => {
        if (this.lookTouchId === null) return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier !== this.lookTouchId) continue;
          const dx = t.clientX - this.lookLastX;
          const dy = t.clientY - this.lookLastY;
          this.lookLastX = t.clientX;
          this.lookLastY = t.clientY;
          this.cb?.onLook?.(dx * 1.9, dy * 1.65);
        }
      }, { passive: false });

      const endLook = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier !== this.lookTouchId) continue;
          this.lookTouchId = null;
        }
      };
      this.lookZone.addEventListener('touchend', endLook, { passive: false });
      this.lookZone.addEventListener('touchcancel', endLook, { passive: false });
    }

    // 3. Dedicated Action Buttons (ergonomic thumb arc)
    const fireBtn = document.querySelector('#t-fire');
    if (fireBtn) {
      let fireTouchId = null;
      fireBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (fireTouchId !== null) return;
        fireTouchId = e.changedTouches[0].identifier;
        this.firing = true;
        fireBtn.classList.add('pressed');
        this.cb?.onFireStart?.();
      }, { passive: false });
      // Allow dragging slightly on the Fire button to aim while shooting!
      fireBtn.addEventListener('touchmove', (e) => {
        e.preventDefault();
      }, { passive: false });
      const endFire = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === fireTouchId) {
            fireTouchId = null;
            this.firing = false;
            fireBtn.classList.remove('pressed');
            this.cb?.onFireEnd?.();
          }
        }
      };
      fireBtn.addEventListener('touchend', endFire, { passive: false });
      fireBtn.addEventListener('touchcancel', endFire, { passive: false });
    }

    const bindTap = (sel, fn) => {
      const el = document.querySelector(sel);
      if (!el) return;
      el.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('pressed');
        fn();
      }, { passive: false });
      el.addEventListener('touchend', () => el.classList.remove('pressed'), { passive: true });
      el.addEventListener('touchcancel', () => el.classList.remove('pressed'), { passive: true });
    };

    bindTap('#t-orb', () => this.cb?.onOrb?.());
    bindTap('#t-ads', () => {
      this.setAdsUI(!this.ads);
      this.cb?.onAdsToggle?.(this.ads);
    });
    bindTap('#t-jump', () => this.cb?.onJump?.());
    bindTap('#t-dash', () => this.cb?.onDash?.());
    bindTap('#t-reload', () => this.cb?.onReload?.());
    bindTap('#t-nova', () => this.cb?.onNova?.());
    bindTap('#t-use', () => this.cb?.onUse?.());
    bindTap('#t-pause', () => this.cb?.onPause?.());
    bindTap('#t-pause-top', () => this.cb?.onPause?.());
    bindTap('#t-fs', () => this.toggleFullscreen());
    bindTap('#rotate-dismiss', () => {
      document.querySelector('#rotate-hint')?.classList.add('dismissed');
    });
  }
}
