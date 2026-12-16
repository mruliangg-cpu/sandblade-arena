// Unified input: keyboard+mouse, touch (joystick, look-drag, buttons), gamepad
import { save } from './data.js';

export const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

export const In = {
  mx: 0, my: 0, lookX: 0, lookY: 0,
  attack: false, block: false, sprint: false,
  pressed: {}, // jump, kick, spell, dash, use, pause
  enabled: false, locked: false,
  keys: {},
  press(k) { this.pressed[k] = true; },
  take(k) { const v = !!this.pressed[k]; this.pressed[k] = false; return v; },
  clearPressed() { this.pressed = {}; },
  consumeLook() { const x = this.lookX, y = this.lookY; this.lookX = this.lookY = 0; return [x, y]; },
};

const canvas = () => document.getElementById('c');

export function initInput(onPause) {
  // ---------- keyboard ----------
  addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    const c = e.code; if (In.keys[c]) { if (c !== 'Space') return; } In.keys[c] = true;
    if (!In.enabled) return;
    if (c === 'Space') { In.press('jump'); e.preventDefault(); }
    if (c === 'KeyF') In.press('kick');
    if (c === 'KeyQ') In.press('spell');
    if (c === 'KeyC' || c === 'AltLeft') { In.press('dash'); e.preventDefault(); }
    if (c === 'KeyE') In.press('use');
    if (c === 'KeyR') In.press('potion');
    if (c === 'Digit1') In.press('sk1');
    if (c === 'KeyT' || c === 'KeyG') In.press('throw');
    if (c === 'Digit2') In.press('sk2');
    if (c === 'Escape' || c === 'KeyP') onPause();
  });
  addEventListener('keyup', e => { In.keys[e.code] = false; });
  addEventListener('blur', () => { In.keys = {}; In.attack = In.block = false; });
  // ---------- mouse ----------
  const cv = canvas();
  cv.addEventListener('mousedown', e => {
    if (!In.enabled || isTouch) return;
    if (!In.locked) { cv.requestPointerLock?.(); return; }
    if (e.button === 0) In.attack = true;
    if (e.button === 2) In.block = true;
  });
  addEventListener('mouseup', e => { if (e.button === 0) In.attack = false; if (e.button === 2) In.block = false; });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => {
    if (!In.locked) return;
    In.lookX += e.movementX * 0.0022 * save.settings.sens;
    In.lookY += e.movementY * 0.0022 * save.settings.sens * (save.settings.invert ? -1 : 1);
  });
  document.addEventListener('pointerlockchange', () => {
    const was = In.locked;
    In.locked = document.pointerLockElement === cv;
    if (was && !In.locked && In.enabled && !isTouch) onPause(true);
  });
  // ---------- touch ----------
  const zone = document.getElementById('stickZone'), stick = document.getElementById('stick'), knob = document.getElementById('knob');
  let stickId = null, sx = 0, sy = 0, lookId = null, lx = 0, ly = 0;
  const R = 58;
  zone.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) if (stickId === null) { stickId = t.identifier; sx = t.clientX; sy = t.clientY; stick.style.display = 'block'; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; knob.style.transform = ''; }
    e.preventDefault();
  }, { passive: false });
  const lookZone = document.getElementById('lookZone');
  lookZone.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    e.preventDefault();
  }, { passive: false });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        let dx = t.clientX - sx, dy = t.clientY - sy; const d = Math.hypot(dx, dy);
        if (d > R) { sx += dx * (1 - R / d); sy += dy * (1 - R / d); dx = t.clientX - sx; dy = t.clientY - sy; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        In.mx = dx / R; In.my = -dy / R;
      } else if (t.identifier === lookId) {
        In.lookX += (t.clientX - lx) * 0.0062 * save.settings.sens;
        In.lookY += (t.clientY - ly) * 0.0062 * save.settings.sens * (save.settings.invert ? -1 : 1);
        lx = t.clientX; ly = t.clientY;
      } else if (btnTouch[t.identifier]) {
        // allow look while holding attack/block (drag from button)
        const b = btnTouch[t.identifier];
        if (b.k === 'atk' || b.k === 'blk') {
          In.lookX += (t.clientX - b.x) * 0.0062 * save.settings.sens; In.lookY += (t.clientY - b.y) * 0.0062 * save.settings.sens * (save.settings.invert ? -1 : 1);
          b.x = t.clientX; b.y = t.clientY;
        }
      }
    }
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; In.mx = In.my = 0; stick.style.display = 'none'; }
      if (t.identifier === lookId) lookId = null;
      const b = btnTouch[t.identifier];
      if (b) { delete btnTouch[t.identifier]; b.el.classList.remove('on'); if (b.k === 'atk') In.attack = false; if (b.k === 'blk') In.block = false; }
    }
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  const btnTouch = {};
  document.querySelectorAll('.tb').forEach(el => {
    el.addEventListener('touchstart', e => {
      const k = el.dataset.k;
      for (const t of e.changedTouches) btnTouch[t.identifier] = { el, k, x: t.clientX, y: t.clientY };
      el.classList.add('on');
      if (k === 'atk') In.attack = true; else if (k === 'blk') In.block = true; else In.press(k);
      e.preventDefault(); e.stopPropagation();
    }, { passive: false });
  });
}

let padPrev = {};
export function pollInput() {
  // keyboard movement
  if (!isTouch || Object.values(In.keys).some(Boolean)) {
    const k = In.keys;
    const x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    const y = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    if (x || y || !isTouch) { In.mx = x; In.my = y; }
    In.sprint = !!(k.ShiftLeft || k.ShiftRight);
  }
  // gamepad
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = pads && pads[0];
  if (p) {
    const dz = v => Math.abs(v) < 0.18 ? 0 : v;
    const ax = dz(p.axes[0]), ay = dz(p.axes[1]), rx = dz(p.axes[2]), ry = dz(p.axes[3]);
    if (ax || ay) { In.mx = ax; In.my = -ay; }
    In.lookX += rx * 0.06 * save.settings.sens; In.lookY += ry * 0.045 * save.settings.sens;
    const b = i => p.buttons[i] && p.buttons[i].pressed;
    const edge = (i, k) => { if (b(i) && !padPrev[i]) In.press(k); padPrev[i] = b(i); };
    In.padAttack = b(7) || b(5); In.padBlock = b(6) || b(4);
    edge(0, 'jump'); edge(1, 'dash'); edge(2, 'kick'); edge(3, 'spell'); edge(9, 'pause'); edge(10, 'use');
    In.sprint = In.sprint || b(10);
  }
}
