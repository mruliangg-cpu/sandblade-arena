// First-person viewmodel (arms, weapon, shield, spell, kick)
import * as THREE from 'three';
import { buildWeapon, buildShield, mat, addOutline } from './char.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WEAPONS, WSKINS, ARMORS } from './data.js';

export function skinWeapon(g, skinId) {
  const s = WSKINS.find(x => x.id === skinId);
  if (!s || !s.c) return g;
  const m = mat(s.c, 0.8, s.glow || 0);
  g.traverse(o => { if (o.isMesh && o.material.metalness >= 0.75) o.material = m; });
  return g;
}

const L = (a, b, t) => a + (b - a) * t;
const eo = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const ei = t => t * t * t;

function arm(skin, bracer, side) {
  const hand = new THREE.Group();
  const add = (g, m, x, y, z, o = 0.004) => { const k = new THREE.Mesh(g, m); k.position.set(x, y, z); hand.add(k); if (o) addOutline(k, o); return k; };
  const sk = mat(skin);
  add(new RoundedBoxGeometry(0.1, 0.095, 0.115, 4, 0.032), sk, 0, 0, 0);
  for (let i = 0; i < 4; i++) { const f = add(new THREE.CapsuleGeometry(0.017, 0.07, 4, 8), sk, -0.036 + i * 0.024, 0.032, -0.052, 0.003); f.rotation.z = Math.PI / 2 * 0; f.rotation.x = Math.PI / 2; f.scale.set(1, 1, 1); }
  const th = add(new THREE.CapsuleGeometry(0.019, 0.05, 4, 8), sk, side * 0.05, 0.0, -0.03, 0.003); th.rotation.set(0.4, 0, side * 0.9);
  const dir = new THREE.Vector3(side * 0.06, -0.42, 0.62).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const fa = add(new THREE.CylinderGeometry(0.068, 0.05, 0.5, 18), sk, 0, 0, 0, 0.005); fa.position.copy(dir.clone().multiplyScalar(0.3)); fa.quaternion.copy(q);
  const wr = add(new THREE.SphereGeometry(0.05, 14, 10), sk, 0, 0, 0, 0); wr.position.copy(dir.clone().multiplyScalar(0.06));
  const br = add(new THREE.CylinderGeometry(0.068, 0.06, 0.2, 18), mat(bracer), 0, 0, 0, 0.004); br.position.copy(dir.clone().multiplyScalar(0.17)); br.quaternion.copy(q);
  for (const t of [0.1, 0.24]) { const r = add(new THREE.TorusGeometry(0.064 - t * 0.02, 0.008, 6, 20), mat(0x45260f), 0, 0, 0, 0); r.position.copy(dir.clone().multiplyScalar(t)); r.quaternion.copy(q); r.rotateX(Math.PI / 2); }
  return hand;
}

const POSE = {
  R: { p: [0.32, -0.36, -0.58], r: [0, 0, 0] },
  L: { p: [-0.34, -0.34, -0.56], r: [0, 0, 0] },
};

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(62, 1, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight(0xfff0d8, 0x7a5a3a, 1.9));
    const d = new THREE.DirectionalLight(0xffe0b0, 2.4); d.position.set(-1, 1.6, 0.8); this.scene.add(d);
    this.root = new THREE.Group(); this.cam.add(this.root); this.scene.add(this.cam);
    this.t = 0; this.bob = 0; this.sway = new THREE.Vector2(); this.kickLeg = null; this.orb = null;
  }
  build(look) {
    this.root.clear();
    const tier = look.armor | 0;
    const bracer = tier ? ARMORS[tier].c : 0x5a3519;
    this.R = arm(look.skin, bracer, -1); this.root.add(this.R);
    this.Lh = arm(look.skin, bracer, 1); this.root.add(this.Lh);
    this.wkey = look.weapon; this.w = WEAPONS[look.weapon];
    this.wm = new THREE.Group(); this.wm.position.set(0, 0, -0.01); this.wm.rotation.set(-2.05, 0, 0.12); this.R.add(this.wm);
    const wg = skinWeapon(buildWeapon(look.weapon, 0.006), look.wskin); wg.scale.setScalar(0.62); this.wm.add(wg);
    if (look.weapon === 'spear') wg.position.z = -0.3;
    if (look.weapon === 'hammer') wg.position.z = -0.16;
    this.hasShield = look.shield !== 'none' && !this.w.twoHand;
    this.sm = new THREE.Group(); this.Lh.add(this.sm);
    if (this.hasShield) {
      const s = buildShield(look.shield, look.tunic, 0.008); s.rotation.y = 0.0; s.position.set(0.02, 0.06, -0.06);
      const sc = look.shield === 'tower' ? 0.36 : 0.42; s.scale.setScalar(sc); this.sm.add(s);
    }
    // kick leg
    const leg = this.kickLeg = new THREE.Group();
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.5, 3, 8), mat(look.skin)); shin.position.y = -0.3; leg.add(shin);
    if (tier) { const g = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.3, 3, 8), mat(ARMORS[tier].c, 0.6)); g.position.set(0, -0.28, -0.02); leg.add(g); }
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.3), mat(0x5a3519)); foot.position.set(0, -0.02, -0.1); leg.add(foot);
    leg.visible = false; this.root.add(leg);
    // spell orb
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(140,200,255,.9)'); g.addColorStop(0.7, 'rgba(90,80,255,.35)'); g.addColorStop(1, 'rgba(60,40,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.orb = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.orb.scale.setScalar(0.22); this.orb.position.set(0, 0.06, -0.08); this.orb.visible = false; this.Lh.add(this.orb);
    this.orbLight = new THREE.PointLight(0x8ab8ff, 0, 2); this.Lh.add(this.orbLight);
  }
  setHeld(kind) {
    if (this.heldObj) { this.root.remove(this.heldObj); this.heldObj = null; }
    if (!kind) return;
    const g = new THREE.Group(); let m;
    if (kind === 'barrel') m = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.9, 14), mat(0x7a4b22));
    else if (kind === 'crate') m = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.75), mat(0x8a5a2b));
    else if (kind === 'rock') m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), mat(0x8a8078));
    else if (kind === 'log') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.5, 10), mat(0x6a4422)); m.rotation.z = Math.PI / 2; }
    else { m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), mat(0xb5653a)); m.scale.y = 1.25; }
    g.add(m); g.position.set(0, -0.28, -0.85); g.scale.setScalar(0.62); this.root.add(g); this.heldObj = g;
  }
  resize(aspect, fov) { this.cam.aspect = aspect; this.cam.fov = Math.min(70, fov * 0.85); this.cam.updateProjectionMatrix(); }
  // st: {anim, k, combo, moving, speed, ground, blocking, charge, hurt, mana}
  update(dt, st, lookD) {
    this.t += dt; const t = this.t;
    if (!this.R) return;
    // bob & sway
    const sp = st.ground ? Math.min(1, st.speed / 6) : 0;
    this.bob += dt * (6 + sp * 5) * (sp > 0.05 ? 1 : 0.3);
    const bx = Math.sin(this.bob) * 0.018 * sp, by = -Math.abs(Math.cos(this.bob)) * 0.022 * sp + Math.sin(t * 1.6) * 0.004;
    this.sway.x = L(this.sway.x, -lookD[0] * 1.8, Math.min(1, dt * 10)); this.sway.y = L(this.sway.y, lookD[1] * 1.8, Math.min(1, dt * 10));
    this.root.position.set(bx + this.sway.x * 0.05, by + this.sway.y * 0.04 - (st.ground ? 0 : 0.03), 0);
    this.root.rotation.z = this.sway.x * 0.08;
    const fists = this.wkey === 'fists', spear = this.wkey === 'spear', heavy = !!this.w.twoHand;
    // defaults
    let R = { p: [...POSE.R.p], r: [0, 0, 0] }, Lp = { p: [...POSE.L.p], r: [0, 0, 0] };
    if (fists) { R.p = [0.24, -0.27, -0.5]; Lp.p = [-0.24, -0.27, -0.52]; R.r = [0.2, 0, 0]; Lp.r = [0.2, 0, 0]; }
    if (heavy) { R.p = [0.22, -0.32, -0.5]; R.r = [0, 0.3, 0.35]; Lp.p = [0.05, -0.42, -0.42]; Lp.r = [0.3, 0.3, 0.3]; }
    if (this.hasShield) { Lp.p = [-0.5, -0.46, -0.6]; Lp.r = [0, 1.05, 0.1]; }
    const k = st.k || 0, a = st.anim;
    const combo = st.combo || 0;
    const setP = (P, p, r) => { P.p = p; P.r = r; };
    const mixP = (P, A, B, e) => { P.p = A.p.map((v, i) => L(v, B.p[i], e)); P.r = A.r.map((v, i) => L(v, B.r[i], e)); };
    if (a === 'wind' || a === 'strike' || a === 'recover') {
      let W, S;
      if (fists) {
        const left = combo % 2 === 1;
        W = { p: left ? [-0.2, -0.24, -0.38] : [0.22, -0.24, -0.38], r: [0.35, 0, 0] };
        S = { p: left ? [-0.06, -0.16, -0.9] : [0.06, -0.16, -0.9], r: [-0.1, 0, 0] };
        if (combo === 2) { W = { p: [0.2, -0.45, -0.4], r: [0.6, 0, 0] }; S = { p: [0.08, -0.08, -0.7], r: [-0.6, 0, 0] }; }
        const P = left ? Lp : R; const rest = left ? { p: [...Lp.p], r: [...Lp.r] } : { p: [...R.p], r: [...R.r] };
        if (a === 'wind') mixP(P, rest, W, eo(k)); else if (a === 'strike') mixP(P, W, S, eo(k)); else mixP(P, S, rest, eo(k));
      } else if (spear) {
        W = { p: [0.28, -0.24, -0.25], r: [0.15, 0, 0.1] }; S = { p: [0.1, -0.2, -1.1], r: [0.05, 0, 0.05] };
        const rest = { p: [...R.p], r: [...R.r] };
        if (a === 'wind') mixP(R, rest, W, eo(k)); else if (a === 'strike') mixP(R, W, S, eo(k)); else mixP(R, S, rest, eo(k));
        this.wm.rotation.set(-1.62, 0.05, 0.1);
      } else {
        const arcs = [
          [{ p: [0.5, -0.05, -0.42], r: [0.2, -0.5, -0.9] }, { p: [-0.35, -0.38, -0.62], r: [-0.2, 0.9, 0.6] }],
          [{ p: [-0.3, -0.1, -0.45], r: [0.1, 0.6, 1.0] }, { p: [0.5, -0.4, -0.6], r: [-0.2, -0.8, -0.5] }],
          [{ p: [0.18, 0.12, -0.3], r: [1.0, -0.1, -0.1] }, { p: [0.0, -0.45, -0.78], r: [-1.1, 0.1, 0.1] }],
        ];
        let [A, B] = st.heavy ? [{ p: [0.32, 0.15, -0.2], r: [1.25, -0.2, -0.3] }, { p: [0.0, -0.5, -0.85], r: [-1.3, 0.2, 0.2] }] : arcs[combo % 3];
        const rest = { p: [...R.p], r: [...R.r] };
        if (a === 'wind') { mixP(R, rest, A, eo(k)); if (st.heavy && st.charge) { R.p[0] += Math.sin(t * 60) * 0.004 * st.charge; R.p[1] += Math.cos(t * 55) * 0.004 * st.charge; } }
        else if (a === 'strike') mixP(R, A, B, eo(k));
        else mixP(R, B, rest, eo(k));
        if (heavy) { Lp.p = R.p.map((v, i) => v + [-0.12, -0.1, 0.12][i]); Lp.r = [...R.r]; }
      }
    } else if (spear) this.wm.rotation.set(-1.75, 0.05, 0.1);
    if (!spear && a !== 'wind' && a !== 'strike' && a !== 'recover') this.wm.rotation.set(-2.05, 0, 0.12);
    if (this.heldObj) { setP(R, [0.2, -0.36, -0.62], [0.5, 0, 0.5]); setP(Lp, [-0.2, -0.36, -0.62], [0.5, 0, -0.5]); this.heldObj.position.y = -0.28 + Math.sin(t * 2) * 0.01; this.wm.visible = false; } else this.wm.visible = true;
    if (st.blocking && !this.heldObj) {
      if (this.hasShield) { setP(Lp, [-0.1, -0.22, -0.5], [0, 0.12, 0]); R.p = [0.36, -0.36, -0.5]; }
      else if (fists) { setP(R, [0.1, -0.12, -0.36], [0.4, 0, -0.3]); setP(Lp, [-0.1, -0.12, -0.36], [0.4, 0, 0.3]); }
      else { setP(R, [0.2, -0.15, -0.45], [0, 0, 1.35]); if (heavy) setP(Lp, [-0.2, -0.16, -0.45], [0, 0, 1.35]); }
    }
    if (a === 'cast') {
      const e = Math.sin(Math.min(1, k) * Math.PI);
      setP(Lp, [L(Lp.p[0], -0.08, e), L(Lp.p[1], -0.12, e), L(Lp.p[2], -0.75, e)], [L(Lp.r[0], -0.3, e), Lp.r[1] * (1 - e), 0]);
      this.orb.visible = true; this.orb.scale.setScalar(0.18 + e * 0.25 + Math.random() * 0.05); this.orbLight.intensity = e * 3;
    } else if (st.mana >= 1 && !st.blocking) {
      this.orb.visible = !this.hasShield; this.orb.scale.setScalar(0.09 + Math.sin(t * 6) * 0.01); this.orbLight.intensity = 0;
    } else { this.orb.visible = false; this.orbLight.intensity = 0; }
    // kick
    if (a === 'kick') {
      const e = Math.sin(Math.min(1, k) * Math.PI);
      this.kickLeg.visible = true; this.kickLeg.position.set(0.05, L(-1.1, -0.35, e), L(-0.4, -0.85, e)); this.kickLeg.rotation.set(L(0.3, 1.45, e), 0, 0);
      R.p[1] -= 0.1 * e; Lp.p[1] -= 0.1 * e;
    } else this.kickLeg.visible = false;
    if (st.hurt > 0) { R.p[1] -= st.hurt * 0.06; Lp.p[1] -= st.hurt * 0.06; }
    if (a === 'dead') { R.p[1] -= 0.6; Lp.p[1] -= 0.6; }
    // smooth
    const s = Math.min(1, dt * (a === 'strike' ? 40 : 16));
    for (const [G, P] of [[this.R, R], [this.Lh, Lp]]) {
      G.position.x = L(G.position.x, P.p[0], s); G.position.y = L(G.position.y, P.p[1], s); G.position.z = L(G.position.z, P.p[2], s);
      G.rotation.x = L(G.rotation.x, P.r[0], s); G.rotation.y = L(G.rotation.y, P.r[1], s); G.rotation.z = L(G.rotation.z, P.r[2], s);
    }
  }
}
