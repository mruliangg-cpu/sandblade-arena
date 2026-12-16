// Particles + synthesized audio
import * as THREE from 'three';
import { save } from './data.js';

// ================= AUDIO =================
export const Snd = {
  ac: null, master: null, sfx: null, mus: null, noise: null, crowdG: null, musicOn: false,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ac = this.ac = new AC();
    this.master = ac.createGain(); this.master.connect(ac.destination);
    this.sfx = ac.createGain(); this.sfx.connect(this.master);
    this.mus = ac.createGain(); this.mus.connect(this.master);
    this.setVol();
    const len = ac.sampleRate * 2, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = b;
    // crowd ambience
    const src = ac.createBufferSource(); src.buffer = b; src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    const bp2 = ac.createBiquadFilter(); bp2.type = 'lowpass'; bp2.frequency.value = 1800;
    this.crowdG = ac.createGain(); this.crowdG.gain.value = 0.0;
    src.connect(bp); bp.connect(bp2); bp2.connect(this.crowdG); this.crowdG.connect(this.sfx); src.start();
    this.startMusic();
  },
  setVol() { if (!this.ac) return; this.sfx.gain.value = save.settings.sfx; this.mus.gain.value = save.settings.music * 0.55; },
  crowd(level) { if (this.crowdG) this.crowdG.gain.setTargetAtTime(0.025 + level * 0.12, this.ac.currentTime, 0.3); },
  env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); },
  nz(t, dur, type, freq, q, peak, dest) {
    const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 1;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq[0], t); if (freq[1]) f.frequency.exponentialRampToValueAtTime(freq[1], t + dur); f.Q.value = q;
    const g = ac.createGain(); this.env(g, t, 0.005, dur, peak);
    s.connect(f); f.connect(g); g.connect(dest || this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  osc(t, type, f0, f1, dur, peak, dest) {
    const ac = this.ac, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); this.env(g, t, 0.004, dur, peak); o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.05);
  },
  play(name, vol = 1) {
    if (!this.ac) return; const t = this.ac.currentTime, v = vol;
    switch (name) {
      case 'swing': this.nz(t, 0.16, 'bandpass', [600, 2600], 1.2, 0.35 * v); break;
      case 'swingH': this.nz(t, 0.3, 'bandpass', [300, 1500], 1.0, 0.5 * v); break;
      case 'hit': this.osc(t, 'sine', 150, 50, 0.18, 0.8 * v); this.nz(t, 0.12, 'lowpass', [1800, 300], 0.7, 0.6 * v); break;
      case 'hitH': this.osc(t, 'sine', 110, 35, 0.3, 1.0 * v); this.nz(t, 0.25, 'lowpass', [2500, 200], 0.7, 0.8 * v); this.osc(t, 'square', 70, 40, 0.12, 0.15 * v); break;
      case 'clang': for (const f of [1240, 1870, 2710, 3530]) this.osc(t, 'triangle', f, f * 0.98, 0.45, 0.09 * v); this.nz(t, 0.08, 'highpass', [3000], 0.5, 0.35 * v); break;
      case 'parry': for (const f of [1500, 2250, 3020, 4100]) this.osc(t, 'sine', f, f * 1.01, 0.7, 0.12 * v); this.nz(t, 0.1, 'highpass', [4000], 0.5, 0.4 * v); break;
      case 'kick': this.osc(t, 'sine', 200, 60, 0.14, 0.7 * v); this.nz(t, 0.08, 'lowpass', [900], 0.5, 0.4 * v); break;
      case 'zap': this.nz(t, 0.5, 'bandpass', [3000, 400], 2, 0.6 * v); this.osc(t, 'sawtooth', 900, 60, 0.45, 0.25 * v); this.osc(t + 0.03, 'square', 1400, 100, 0.3, 0.12 * v); break;
      case 'hurt': this.osc(t, 'sine', 90, 45, 0.22, 0.7 * v); this.nz(t, 0.15, 'lowpass', [700, 200], 0.6, 0.5 * v); break;
      case 'die': this.osc(t, 'sine', 120, 30, 0.5, 0.6 * v); this.nz(t + 0.05, 0.4, 'lowpass', [600, 100], 0.5, 0.5 * v); break;
      case 'step': this.nz(t, 0.06, 'lowpass', [500], 0.5, 0.05 * v); break;
      case 'jump': this.nz(t, 0.1, 'lowpass', [800], 0.5, 0.12 * v); break;
      case 'coin': this.osc(t, 'square', 1320, 0, 0.08, 0.08 * v); this.osc(t + 0.07, 'square', 1980, 0, 0.18, 0.08 * v); break;
      case 'heal': this.osc(t, 'sine', 520, 1040, 0.35, 0.2 * v); this.osc(t + 0.1, 'sine', 780, 1560, 0.3, 0.12 * v); break;
      case 'buy': [660, 880, 1320].forEach((f, i) => this.osc(t + i * 0.07, 'triangle', f, 0, 0.18, 0.18 * v)); break;
      case 'ui': this.osc(t, 'triangle', 700, 900, 0.06, 0.12 * v); break;
      case 'cheer': this.nz(t, 1.6, 'bandpass', [900, 1300], 0.5, 0.35 * v); this.nz(t + 0.2, 1.4, 'bandpass', [1400, 900], 0.6, 0.25 * v); break;
      case 'horn': for (const [f, d] of [[196, 0], [294, 0.0]]) { const ac = this.ac, o = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.setValueAtTime(300, t); fl.frequency.linearRampToValueAtTime(1800, t + 0.3); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18 * v, t + 0.15); g.gain.setValueAtTime(0.18 * v, t + 1.0); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5); o.connect(fl); fl.connect(g); g.connect(this.sfx); o.start(t + d); o.stop(t + 1.6); } break;
      case 'gate': this.nz(t, 1.0, 'lowpass', [400, 150], 1, 0.3 * v); for (let i = 0; i < 6; i++) this.osc(t + i * 0.12, 'square', 90, 60, 0.06, 0.06 * v); break;
      case 'fire': this.nz(t, 1.2, 'lowpass', [2500, 500], 0.5, 0.35 * v); this.osc(t, 'sine', 70, 40, 0.8, 0.3 * v); break;
      case 'level': [523, 659, 784, 1046, 1318].forEach((f, i) => { this.osc(t + i * 0.09, 'triangle', f, 0, 0.35, 0.16 * v); this.osc(t + i * 0.09, 'sine', f * 2, 0, 0.2, 0.05 * v); }); break;
      case 'throw': this.nz(t, 0.25, 'bandpass', [1200, 400], 1.5, 0.3 * v); break;
    }
  },
  startMusic() {
    if (this.musicOn || !this.ac) return; this.musicOn = true;
    const ac = this.ac, bpm = 100, step = 60 / bpm / 2; let next = ac.currentTime + 0.1, i = 0;
    const bass = [55, 55, 65.4, 55, 49, 49, 58.3, 49];
    const tick = () => {
      while (next < ac.currentTime + 0.25) {
        const s = i % 16, bar = (i / 16 | 0) % 8;
        if (s % 4 === 0) { this.osc(next, 'sine', 95, 40, 0.35, 0.55, this.mus); }
        if (s === 6 || s === 14) this.osc(next, 'sine', 160, 90, 0.2, 0.3, this.mus);
        if (s % 2 === 1) this.nz(next, 0.05, 'highpass', [6000], 0.5, 0.06, this.mus);
        if (s === 0 || s === 8) { const f = bass[bar]; this.osc(next, 'triangle', f * 2, 0, step * 6, 0.16, this.mus); this.osc(next, 'sawtooth', f, 0, step * 5, 0.05, this.mus); }
        if (s === 4 && bar % 2 === 0) { const f = bass[bar] * 4 * [1, 1.2, 1.5, 1.33][(i / 32 | 0) % 4]; this.osc(next, 'triangle', f, 0, 0.4, 0.05, this.mus); }
        next += step; i++;
      }
    };
    setInterval(tick, 50);
  },
};

// ================= PARTICLES =================
const MAXP = 900;
export class Particles {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3); this.col = new Float32Array(MAXP * 3); this.size = new Float32Array(MAXP);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexColors: true,
      uniforms: { scale: { value: 600 } },
      vertexShader: 'attribute float size; varying vec3 vC; uniform float scale; void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*scale/-mv.z; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec3 vC; void main(){ vec2 d=gl_PointCoord-.5; float r=dot(d,d); if(r>.25) discard; gl_FragColor=vec4(vC, 1.-r*3.2); }',
    });
    this.mat = m;
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; scene.add(this.pts);
    this.p = []; for (let i = 0; i < MAXP; i++) this.p.push({ life: 0 });
    this.i = 0;
    // additive sparks layer
    const g2 = g.clone(); // separate buffers for glow
    this.gpos = new Float32Array(MAXP * 3); this.gcol = new Float32Array(MAXP * 3); this.gsize = new Float32Array(MAXP);
    g2.setAttribute('position', new THREE.BufferAttribute(this.gpos, 3)); g2.setAttribute('color', new THREE.BufferAttribute(this.gcol, 3)); g2.setAttribute('size', new THREE.BufferAttribute(this.gsize, 1));
    const m2 = m.clone(); m2.blending = THREE.AdditiveBlending; m2.uniforms = m.uniforms;
    this.gpts = new THREE.Points(g2, m2); this.gpts.frustumCulled = false; scene.add(this.gpts);
    this.gp = []; for (let i = 0; i < MAXP; i++) this.gp.push({ life: 0 }); this.gi = 0;
  }
  emit(o, glow) {
    const arr = glow ? this.gp : this.p; const idx = glow ? (this.gi = (this.gi + 1) % MAXP) : (this.i = (this.i + 1) % MAXP);
    const p = arr[idx]; Object.assign(p, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9, drag: 0.98, life: 1, max: 1, size: 0.1, grow: 0, r: 1, gg: 1, b: 1, floor: true }, o); p.max = p.life;
  }
  burst(type, x, y, z, dx = 0, dz = 0, n = 1) {
    const R = (a, b) => a + Math.random() * (b - a);
    if (type === 'blood' && save.settings.blood) for (let i = 0; i < 14 * n; i++) this.emit({ x, y, z, vx: dx * R(1, 4) + R(-1.5, 1.5), vy: R(0.5, 4), vz: dz * R(1, 4) + R(-1.5, 1.5), life: R(0.4, 0.9), size: R(0.05, 0.12), r: R(.55, .8), gg: 0.04, b: 0.04 });
    if (type === 'hit') for (let i = 0; i < 10 * n; i++) this.emit({ x, y, z, vx: dx * R(1, 3) + R(-2, 2), vy: R(0.5, 3), vz: dz * R(1, 3) + R(-2, 2), life: R(0.25, 0.5), size: R(0.06, 0.12), r: 1, gg: .85, b: .55, g: 4 }, true);
    if (type === 'spark') for (let i = 0; i < 22 * n; i++) this.emit({ x, y, z, vx: R(-5, 5) + dx * 3, vy: R(0, 5), vz: R(-5, 5) + dz * 3, life: R(0.2, 0.5), size: R(0.04, 0.09), r: 1, gg: R(.7, .95), b: R(.3, .5), g: 12 }, true);
    if (type === 'dust') for (let i = 0; i < 12 * n; i++) this.emit({ x: x + R(-.3, .3), y: y + 0.1, z: z + R(-.3, .3), vx: R(-1, 1), vy: R(0.2, 1.2), vz: R(-1, 1), life: R(0.6, 1.2), size: R(0.25, 0.5), grow: 0.6, r: .85, gg: .72, b: .52, g: -0.2, drag: 0.94, floor: false });
    if (type === 'fire') for (let i = 0; i < 26 * n; i++) this.emit({ x: x + R(-1.1, 1.1), y: 0.1, z: z + R(-1.1, 1.1), vx: R(-.3, .3), vy: R(2.5, 6), vz: R(-.3, .3), life: R(0.4, 0.9), size: R(0.25, 0.55), grow: -0.3, r: 1, gg: R(.35, .7), b: .1, g: -2, floor: false }, true);
    if (type === 'zap') for (let i = 0; i < 30 * n; i++) this.emit({ x, y, z, vx: R(-3, 3) + dx * 9, vy: R(-1, 2), vz: R(-3, 3) + dz * 9, life: R(0.2, 0.5), size: R(0.06, 0.16), r: R(.5, .8), gg: R(.6, .9), b: 1, g: 0 }, true);
    if (type === 'heal') for (let i = 0; i < 18; i++) this.emit({ x: x + R(-.4, .4), y: y + R(0, 1.6), z: z + R(-.4, .4), vx: 0, vy: R(1, 2), vz: 0, life: R(0.5, 1), size: R(0.08, 0.14), r: .3, gg: 1, b: .4, g: -1, floor: false }, true);
    if (type === 'gold') for (let i = 0; i < 10; i++) this.emit({ x, y, z, vx: R(-2, 2), vy: R(2, 4), vz: R(-2, 2), life: R(0.4, 0.7), size: R(0.06, 0.1), r: 1, gg: .85, b: .2 }, true);
  }
  update(dt) {
    const upd = (arr, pos, col, size) => {
      for (let i = 0; i < MAXP; i++) {
        const p = arr[i];
        if (p.life <= 0) { size[i] = 0; continue; }
        p.life -= dt; p.vy -= p.g * dt; p.vx *= p.drag; p.vz *= p.drag;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.floor && p.y < 0.02) { p.y = 0.02; p.vx *= 0.3; p.vz *= 0.3; p.vy = 0; }
        p.size = Math.max(0, p.size + p.grow * dt);
        const k = Math.max(0, p.life / p.max);
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        col[i * 3] = p.r * (0.4 + 0.6 * k); col[i * 3 + 1] = p.gg * (0.4 + 0.6 * k); col[i * 3 + 2] = p.b * (0.4 + 0.6 * k);
        size[i] = p.size * Math.min(1, k * 3);
      }
    };
    upd(this.p, this.pos, this.col, this.size); upd(this.gp, this.gpos, this.gcol, this.gsize);
    for (const pts of [this.pts, this.gpts]) { const a = pts.geometry.attributes; a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = true; }
  }
  setScale(h) { this.mat.uniforms.scale.value = h * 0.9; }
}

// lightning bolt lines
export class Bolts {
  constructor(scene) { this.scene = scene; this.list = []; this.mat = new THREE.LineBasicMaterial({ color: 0xbfe4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); }
  add(a, b, life = 0.25) {
    const pts = []; const n = 10;
    for (let i = 0; i <= n; i++) { const t = i / n, j = (i === 0 || i === n) ? 0 : 0.35; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t + (Math.random() - .5) * j, a.y + (b.y - a.y) * t + (Math.random() - .5) * j, a.z + (b.z - a.z) * t + (Math.random() - .5) * j)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.mat.clone()); this.scene.add(l); this.list.push({ l, life, max: life });
  }
  update(dt) { this.list = this.list.filter(o => { o.life -= dt; o.l.material.opacity = Math.max(0, o.life / o.max); if (o.life <= 0) { this.scene.remove(o.l); o.l.geometry.dispose(); return false; } return true; }); }
}
