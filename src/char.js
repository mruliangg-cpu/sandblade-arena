// Stylized gladiator model (toon shading + ink outlines) with procedural animation
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ARMORS, WEAPONS } from './data.js';

// ---------------- materials ----------------
let gradMap = null;
function toonGrad() {
  if (gradMap) return gradMap;
  const d = new Uint8Array([95, 95, 95, 255, 170, 170, 170, 255, 230, 230, 230, 255, 255, 255, 255, 255]);
  gradMap = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat); gradMap.minFilter = gradMap.magFilter = THREE.NearestFilter; gradMap.needsUpdate = true;
  return gradMap;
}
const matCache = new Map();
export function mat(color, metal = 0, emissive = 0) {
  const k = color + '|' + metal + '|' + emissive;
  let m = matCache.get(k);
  if (!m) {
    m = metal
      ? new THREE.MeshStandardMaterial({ color, metalness: Math.min(0.85, metal), roughness: 0.3, emissive, emissiveIntensity: emissive ? 0.8 : 0, envMapIntensity: 1.2 })
      : new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, emissive, emissiveIntensity: emissive ? 0.8 : 0, envMapIntensity: 0.6 });
    matCache.set(k, m);
  }
  return m;
}
const outlineMats = {};
export function outlineMat(w) {
  const key = w.toFixed(4);
  if (outlineMats[key]) return outlineMats[key];
  return outlineMats[key] = new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { w: { value: w } },
    vertexShader: 'uniform float w; void main(){ vec3 p = position + normal * w; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.08,0.045,0.025,1.0); }',
  });
}
export let OUTLINES = false;
export const setOutlines = v => { OUTLINES = v; };
export function addOutline(mesh, w = 0.011) {
  if (!OUTLINES || !w || !mesh.geometry.attributes.normal) return;
  const o = new THREE.Mesh(mesh.geometry, outlineMat(w)); o.castShadow = false; mesh.add(o);
}

// ---------------- geometry helpers ----------------
const geoCache = {};
const G = (k, f) => geoCache[k] || (geoCache[k] = f());
const sph = (r, ws = 16, hs = 12) => G(`s${r}|${ws}|${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
const cap = (r, l, s = 12) => G(`c${r}|${l}|${s}`, () => new THREE.CapsuleGeometry(r, l, 5, s));
const cyl = (a, b, h, s = 14) => G(`y${a}|${b}|${h}|${s}`, () => new THREE.CylinderGeometry(a, b, h, s));
const rbox = (x, y, z, r) => G(`r${x}|${y}|${z}|${r}`, () => new RoundedBoxGeometry(x, y, z, 3, r));
const tor = (r, t, rs = 8, ts = 24) => G(`t${r}|${t}|${rs}|${ts}`, () => new THREE.TorusGeometry(r, t, rs, ts));
const cone = (r, h, s = 10) => G(`k${r}|${h}|${s}`, () => new THREE.ConeGeometry(r, h, s));
const dome = (r, th = Math.PI / 2) => G(`d${r}|${th}`, () => new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, th));

// mesh helper: outline width is in world units, compensated for non-uniform scale
function M(geo, m, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ow = 0.011) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true;
  parent.add(o); if (ow) addOutline(o, ow / Math.max(0.35, Math.min(sx, sy, sz))); return o;
}
const pivot = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };

const STEEL = 0xe3e9f0, DSTEEL = 0x8f98a3, WOOD = 0x8a5527, DWOOD = 0x5a3416, GOLD = 0xf2c14e, BRONZE = 0xd0903f, LEATHER = 0x6a3e1c, DLEATHER = 0x45260f;

// ---------------- weapons (blade along +Z from grip) ----------------
function bladeGeo(len, width, leaf) {
  return G(`blade${len}|${width}|${leaf}`, () => {
    const s = new THREE.Shape(), w = width / 2;
    s.moveTo(-w * 0.8, 0);
    if (leaf) s.quadraticCurveTo(-w * 1.3, len * 0.55, -w * 0.5, len * 0.85); else s.lineTo(-w, len * 0.86);
    s.lineTo(0, len);
    if (leaf) { s.lineTo(w * 0.5, len * 0.85); s.quadraticCurveTo(w * 1.3, len * 0.55, w * 0.8, 0); } else { s.lineTo(w, len * 0.86); s.lineTo(w * 0.8, 0); }
    s.lineTo(-w * 0.8, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 1, curveSegments: 8 });
    g.translate(0, 0, -0.003);
    g.rotateX(Math.PI / 2); // shape Y -> +Z forward
    return g;
  });
}
export function buildWeapon(key, ow = 0.008) {
  const g = new THREE.Group();
  const w = WEAPONS[key];
  if (!w || key === 'fists') return g;
  const glow = w.glow || 0;
  const X = (geo, m, x, y, z, rx = 0, o = ow, s = [1, 1, 1]) => { const k = M(geo, m, g, x, y, z, s[0], s[1], s[2], o); k.rotation.x = rx; return k; };
  const grip = (len = 0.16, z = 0) => { X(cyl(0.021, 0.023, len, 10), mat(LEATHER), 0, 0, z, Math.PI / 2); for (let i = -1; i <= 1; i++) X(tor(0.023, 0.006, 4, 12), mat(DLEATHER), 0, 0, z + i * len * 0.3, 0, 0); };
  switch (key) {
    case 'club': {
      const lg = G('clubLathe', () => { const pts = [new THREE.Vector2(0, 0)]; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.024 + t * t * 0.052, t * 0.76)); } pts.push(new THREE.Vector2(0.05, 0.8), new THREE.Vector2(0, 0.81)); return new THREE.LatheGeometry(pts, 14); });
      X(lg, mat(WOOD), 0, 0, -0.08, Math.PI / 2);
      X(cyl(0.03, 0.03, 0.06, 12), mat(DLEATHER), 0, 0, -0.02, Math.PI / 2, 0);
      for (let i = 0; i < 8; i++) { const a = i * 2.39, z = 0.36 + (i % 3) * 0.12; const r = 0.03 + (z + 0.08) * (z + 0.08) * 0.08; const st = M(cone(0.017, 0.05, 6), mat(DSTEEL, 0.6), g, Math.cos(a) * r, Math.sin(a) * r, z, 1, 1, 1, 0); st.rotation.set(0, 0, a - Math.PI / 2); }
      break;
    }
    case 'gladius': case 'spatha': case 'sunblade': {
      const L = key === 'gladius' ? 0.5 : key === 'spatha' ? 0.78 : 0.86, gold = key === 'sunblade';
      grip(0.15, -0.03);
      X(sph(0.038, 12, 8), mat(gold ? GOLD : BRONZE, 0.7), 0, 0, -0.12);
      X(rbox(0.17, 0.035, 0.04, 0.012), mat(gold ? GOLD : BRONZE, 0.7), 0, 0, 0.06, 0, ow, [gold ? 1.3 : 1, 1, 1]);
      X(bladeGeo(L, key === 'gladius' ? 0.074 : 0.062, key === 'gladius'), mat(gold ? 0xffe1a0 : STEEL, 0.85, glow), 0, 0, 0.07);
      X(rbox(0.012, 0.022, L * 0.72, 0.004), mat(gold ? 0xffb040 : DSTEEL, 0.8, glow), 0, 0, 0.07 + L * 0.4, 0, 0);
      break;
    }
    case 'axe': {
      X(cyl(0.024, 0.028, 0.82, 10), mat(WOOD), 0, 0, 0.3, Math.PI / 2);
      const hg = G('axeHead', () => { const s = new THREE.Shape(); s.moveTo(-0.03, -0.05); s.lineTo(0.08, -0.04); s.quadraticCurveTo(0.2, -0.12, 0.25, -0.13); s.quadraticCurveTo(0.29, 0.03, 0.25, 0.17); s.quadraticCurveTo(0.17, 0.12, 0.08, 0.05); s.lineTo(-0.03, 0.05); s.lineTo(-0.03, -0.05); const g2 = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }); g2.translate(0, 0, -0.009); g2.rotateY(-Math.PI / 2); g2.rotateX(-Math.PI / 2); return g2; });
      X(hg, mat(STEEL, 0.8), 0, 0, 0.64);
      X(cyl(0.033, 0.033, 0.1, 12), mat(DSTEEL, 0.7), 0, 0, 0.64, Math.PI / 2, 0);
      break;
    }
    case 'mace': {
      X(cyl(0.022, 0.025, 0.58, 10), mat(DWOOD), 0, 0, 0.2, Math.PI / 2);
      X(sph(0.075), mat(DSTEEL, 0.8), 0, 0, 0.54);
      for (let i = 0; i < 6; i++) { const f = M(rbox(0.022, 0.13, 0.14, 0.008), mat(STEEL, 0.85), g, 0, 0, 0.54, 1, 1, 1, ow); f.rotation.z = i * Math.PI / 6; }
      X(cone(0.03, 0.08, 8), mat(STEEL, 0.85), 0, 0, 0.64, Math.PI / 2);
      break;
    }
    case 'spear': {
      X(cyl(0.02, 0.022, 1.9, 8), mat(WOOD), 0, 0, 0.55, Math.PI / 2);
      X(bladeGeo(0.32, 0.075, true), mat(STEEL, 0.85), 0, 0, 1.47);
      X(cyl(0.028, 0.022, 0.08, 10), mat(BRONZE, 0.7), 0, 0, 1.46, Math.PI / 2);
      X(cone(0.025, 0.06, 8), mat(BRONZE, 0.7), 0, 0, -0.42, -Math.PI / 2, 0);
      break;
    }
    case 'hammer': {
      X(cyl(0.028, 0.03, 1.12, 10), mat(DWOOD), 0, 0, 0.37, Math.PI / 2);
      X(rbox(0.32, 0.2, 0.2, 0.04), mat(DSTEEL, 0.75), 0, 0, 0.94);
      for (const s of [-1, 1]) M(rbox(0.05, 0.23, 0.23, 0.015), mat(BRONZE, 0.75), g, s * 0.12, 0, 0.94, 1, 1, 1, 0);
      X(cone(0.05, 0.12, 8), mat(STEEL, 0.8), 0, 0, 1.1, Math.PI / 2);
      break;
    }
  }
  return g;
}

export function buildShield(key, color, ow = 0.01) {
  const g = new THREE.Group();
  if (key === 'none') return g;
  const ds = m => { const c = m.clone(); c.side = THREE.DoubleSide; return c; };
  const convex = (r, depth) => G(`shield${r}|${depth}`, () => { const pts = [new THREE.Vector2(0, depth)]; for (let i = 1; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(r * Math.sin(t * Math.PI / 2), depth * Math.cos(t * Math.PI / 2))); } pts.push(new THREE.Vector2(r * 0.97, -0.012)); const lg = new THREE.LatheGeometry(pts, 32); lg.rotateX(Math.PI / 2); return lg; });
  if (key === 'wood') {
    M(convex(0.34, 0.07), ds(mat(WOOD)), g, 0, 0, 0, 1, 1, 1, ow);
    M(tor(0.335, 0.02, 6, 32), mat(DSTEEL, 0.6), g, 0, 0, 0.0, 1, 1, 1, 0);
    M(rbox(0.09, 0.6, 0.04, 0.02), mat(color), g, 0, 0, 0.04, 1, 1, 1, 0);
    M(sph(0.075), mat(DSTEEL, 0.75), g, 0, 0, 0.065, 1, 1, 0.6, ow);
  } else if (key === 'bronze') {
    M(convex(0.42, 0.09), ds(mat(BRONZE, 0.75)), g, 0, 0, 0, 1, 1, 1, ow);
    M(convex(0.3, 0.075), ds(mat(color)), g, 0, 0, 0.022, 1, 1, 1, 0);
    M(tor(0.42, 0.024, 6, 40), mat(GOLD, 0.8), g, 0, 0, 0.0, 1, 1, 1, 0);
    M(sph(0.1), mat(GOLD, 0.8), g, 0, 0, 0.09, 1, 1, 0.6, ow);
  } else if (key === 'tower') {
    const cg = G('scutum', () => { const c = new THREE.CylinderGeometry(0.62, 0.62, 1.05, 20, 1, true, -0.55, 1.1); c.translate(0, 0, -0.56); return c; });
    const sm = mat(color).clone(); sm.side = THREE.DoubleSide;
    M(cg, sm, g, 0, 0, 0, 1, 1, 1, ow);
    const rim = G('scutRim', () => { const c = new THREE.CylinderGeometry(0.63, 0.63, 0.05, 20, 1, true, -0.55, 1.1); c.translate(0, 0, -0.56); return c; });
    const rm = mat(BRONZE, 0.75).clone(); rm.side = THREE.DoubleSide;
    for (const y of [-0.5, 0.5]) M(rim, rm, g, 0, y, 0, 1, 1, 1, 0);
    M(sph(0.1), mat(GOLD, 0.8), g, 0, 0, 0.08, 1, 1, 0.6, ow);
    for (const s of [-1, 1]) for (const y of [-1, 1]) { const w = M(rbox(0.04, 0.32, 0.02, 0.008), mat(GOLD, 0.8), g, s * 0.16, y * 0.24, 0.05, 1, 1, 1, 0); w.rotation.z = s * y * 0.5; }
  }
  return g;
}

let blobTex = null;
function blobShadowTex() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(40,20,5,0.5)'); gr.addColorStop(1, 'rgba(40,20,5,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  blobTex = new THREE.CanvasTexture(c); return blobTex;
}

// ---------------- the humanoid ----------------
export class Humanoid {
  constructor(look) {
    this.look = look;
    const sc = look.scale || 1;
    const skin = mat(look.skin), tunic = mat(look.tunic), hairM = mat(look.hair ?? 0x2a1a10);
    const tier = look.armor | 0, A = ARMORS[tier], metal = tier >= 2;
    const armM = mat(look.armorTint ?? A.c, metal ? 0.75 : 0), armD = mat(A.m, metal ? 0.6 : 0);
    const leather = mat(LEATHER), dleather = mat(DLEATHER);
    const root = this.root = new THREE.Group();
    root.scale.setScalar(sc);
    this.body = pivot(root, 0, 0, 0);
    const hips = this.hips = pivot(this.body, 0, 0.98, 0);
    // pelvis, belt, loincloth
    M(sph(0.155), tunic, hips, 0, -0.03, 0, 1.08, 0.62, 0.8);
    M(tor(0.165, 0.032, 8, 26), leather, hips, 0, 0.05, 0, 1, 1, 0.74).rotation.x = Math.PI / 2;
    M(rbox(0.065, 0.06, 0.03, 0.012), mat(tier >= 4 ? GOLD : BRONZE, 0.7), hips, 0, 0.05, 0.125, 1, 1, 1, 0.006);
    const flap = G('flap', () => { const s = new THREE.Shape(); s.moveTo(-0.1, 0); s.lineTo(0.1, 0); s.lineTo(0.075, -0.3); s.quadraticCurveTo(0, -0.34, -0.075, -0.3); s.lineTo(-0.1, 0); return new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 }); });
    this.flapF = pivot(hips, 0, 0.03, 0.105); M(flap, tunic, this.flapF, 0, 0, 0, 1, 1, 1, 0.007);
    this.flapB = pivot(hips, 0, 0.03, -0.125); M(flap, tunic, this.flapB, 0, 0, -0.014, 1.15, 1, 1, 0.007);
    if (tier >= 2) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; const st = M(rbox(0.05, 0.2, 0.012, 0.005), dleather, hips, Math.sin(a) * 0.17, -0.07, Math.cos(a) * 0.125, 1, 1, 1, 0.005); st.rotation.y = a; }
    // torso (muscular)
    const chest = this.chest = pivot(hips, 0, 0.08, 0);
    M(sph(0.15), skin, chest, 0, 0.14, 0.0, 1.0, 1.15, 0.75);
    M(sph(0.2), skin, chest, 0, 0.34, -0.01, 1.12, 0.95, 0.72);
    for (const s of [-1, 1]) M(sph(0.1), skin, chest, s * 0.085, 0.385, 0.07, 1.2, 0.62, 0.42, 0.006);
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) M(sph(0.04, 10, 8), skin, chest, s * 0.045, 0.24 - i * 0.065, 0.1 - i * 0.004, 1.1, 0.8, 0.5, 0);
    M(sph(0.12), skin, chest, 0, 0.47, -0.02, 1.4, 0.6, 0.85, 0.007);
    if (tier === 1) {
      const strap = M(rbox(0.05, 0.6, 0.02, 0.008), leather, chest, 0, 0.32, 0.128, 1, 1, 1, 0.006); strap.rotation.z = 0.62;
      const strap2 = M(rbox(0.05, 0.6, 0.02, 0.008), leather, chest, 0, 0.32, -0.13, 1, 1, 1, 0.006); strap2.rotation.z = -0.62;
      M(dome(0.11), leather, chest, 0.25, 0.46, 0, 1.05, 0.8, 1.0, 0.007).rotation.z = -0.5;
    }
    if (tier >= 2) {
      M(sph(0.215), armM, chest, 0, 0.34, 0.0, 1.13, 1.0, 0.8, 0.009);
      M(tor(0.19, 0.025, 6, 26), armD, chest, 0, 0.18, 0, 1.1, 1, 0.78).rotation.x = Math.PI / 2;
      if (tier >= 4) M(cyl(0.06, 0.06, 0.02, 16), mat(0xfff0b0, 0.8, 0x553300), chest, 0, 0.38, 0.17, 1, 1, 1, 0.005).rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) M(dome(0.12), armM, chest, s * 0.26, 0.46, 0, 1.05, 0.8, 1.0, 0.008).rotation.z = -s * 0.5;
    }
    // neck & head
    const neck = this.neck = pivot(chest, 0, 0.52, 0);
    M(cyl(0.062, 0.075, 0.14, 12), skin, neck, 0, 0.04, 0, 1, 1, 1, 0.006);
    const head = this.head = pivot(neck, 0, 0.17, 0.01);
    M(sph(0.125, 20, 16), skin, head, 0, 0.01, 0, 0.93, 1.05, 1.0, 0.009);
    M(sph(0.1), skin, head, 0, -0.058, 0.026, 0.92, 0.75, 0.95, 0);
    for (const s of [-1, 1]) M(sph(0.028, 8, 6), skin, head, s * 0.114, 0.0, -0.005, 0.5, 1, 0.8, 0.005);
    M(cone(0.022, 0.055, 8), skin, head, 0, -0.005, 0.125, 1, 1, 1, 0.004).rotation.x = Math.PI / 2 + 0.35;
    const white = mat(0xf7f1e6), pupil = mat(0x1a120c);
    for (const s of [-1, 1]) {
      M(sph(0.021, 10, 8), white, head, s * 0.045, 0.025, 0.1, 1, 0.75, 0.5, 0);
      M(sph(0.011, 8, 6), pupil, head, s * 0.045, 0.024, 0.111, 1, 1, 0.5, 0);
      const br = M(rbox(0.052, 0.014, 0.018, 0.005), hairM, head, s * 0.047, 0.058, 0.105, 1, 1, 1, 0); br.rotation.z = s * -0.2;
    }
    M(rbox(0.045, 0.008, 0.01, 0.003), mat(0x6a2a1a), head, 0, -0.06, 0.113, 1, 1, 1, 0);
    if (look.beard) M(sph(0.1), hairM, head, 0, -0.085, 0.03, 1.0, 0.62, 0.92, 0.008);
    if (tier === 0 && look.hairCap !== false) M(dome(0.13, Math.PI * 0.55), hairM, head, 0, 0.012, -0.01, 0.97, 1.05, 1.03, 0.008);
    if (tier >= 1) {
      const hm = tier === 1 ? leather : armM;
      M(dome(0.142, Math.PI * 0.53), hm, head, 0, 0.012, -0.005, 0.98, 1.05, 1.05, 0.009);
      M(tor(0.138, 0.016, 6, 26), tier === 1 ? dleather : armD, head, 0, 0.02, -0.005, 0.98, 1.05, 1, 0).rotation.x = Math.PI / 2;
      if (tier >= 2) {
        M(cyl(0.18, 0.19, 0.016, 24), armD, head, 0, 0.012, -0.035, 1, 1, 0.92, 0.006);
        const crest = this.crestMesh = pivot(head, 0, 0.13, -0.01);
        const cm = mat(look.crest ?? 0xd22222), big = tier >= 4 ? 1.35 : 1;
        for (let i = 0; i < 9; i++) { const a = -1.25 + i * 0.31; M(sph(0.045 * big, 10, 8), cm, crest, 0, Math.cos(a) * 0.06 * big + 0.04, Math.sin(a) * 0.16 * big, 0.55, 1.3, 1.0, 0.006); }
        M(rbox(0.02, 0.05, 0.3 * big, 0.008), armD, crest, 0, 0, 0, 1, 1, 1, 0);
      }
      if (tier >= 3) {
        const cheek = G('cheek', () => new THREE.CylinderGeometry(0.138, 0.118, 0.13, 10, 1, true, -0.45, 0.9));
        const cm2 = armM.clone(); cm2.side = THREE.DoubleSide;
        for (const s of [-1, 1]) { const ch = M(cheek, cm2, head, 0, -0.05, 0, 1, 1, 1, 0); ch.rotation.y = s * 1.05; }
        M(rbox(0.022, 0.09, 0.02, 0.006), armD, head, 0, 0.03, 0.142, 1, 1, 1, 0.005);
      }
    }
    // arms (+X = left side; character faces +Z)
    const mkArm = (side) => {
      const sh = pivot(chest, side * 0.255, 0.45, -0.01);
      M(sph(0.088), skin, sh, side * 0.012, -0.015, 0, 1, 1, 1, 0.008);
      M(cap(0.064, 0.17), skin, sh, 0, -0.15, 0, 1, 1, 1, 0.009);
      M(sph(0.06), skin, sh, 0, -0.14, 0.03, 0.95, 1.3, 0.9, 0);
      if (tier >= 3 && side < 0) for (let i = 0; i < 3; i++) M(cyl(0.078, 0.072, 0.07, 14), armM, sh, 0, -0.06 - i * 0.07, 0, 1, 1, 1, 0.006);
      const el = pivot(sh, 0, -0.3, 0);
      M(sph(0.055, 10, 8), skin, el, 0, 0, 0, 1, 1, 1, 0);
      M(cap(0.056, 0.16), skin, el, 0, -0.12, 0, 1.05, 1, 1, 0.009);
      M(cyl(0.064, 0.058, 0.13, 14), tier ? mat(A.m, metal ? 0.5 : 0) : leather, el, 0, -0.17, 0, 1, 1, 1, 0.007);
      M(tor(0.063, 0.008, 4, 14), dleather, el, 0, -0.13, 0, 1, 1, 1, 0).rotation.x = Math.PI / 2;
      const hand = pivot(el, 0, -0.29, 0);
      M(rbox(0.085, 0.09, 0.1, 0.03), skin, hand, 0, -0.005, 0.005, 1, 1, 1, 0.007);
      M(cap(0.018, 0.03, 6), skin, hand, -side * 0.045, 0.0, 0.03, 1, 1, 1, 0.004).rotation.x = Math.PI / 2;
      return { sh, el, hand };
    };
    this.armL = mkArm(1); this.armR = mkArm(-1);
    const greave = G('greave', () => new THREE.CylinderGeometry(0.08, 0.072, 0.27, 14, 1, true, -1.3, 2.6));
    const gm = (tier >= 2 ? armM : leather).clone(); gm.side = THREE.DoubleSide;
    const mkLeg = (side) => {
      const hp = pivot(hips, side * 0.095, -0.05, 0);
      M(cap(0.088, 0.25), skin, hp, 0, -0.2, 0, 1.05, 1, 1, 0.009);
      const kn = pivot(hp, 0, -0.45, 0);
      M(sph(0.068, 10, 8), skin, kn, 0, 0.01, 0.01, 1, 1, 1, 0);
      M(cap(0.066, 0.26), skin, kn, 0, -0.2, 0, 1, 1, 1, 0.009);
      M(sph(0.06), skin, kn, 0, -0.12, -0.03, 0.95, 1.4, 0.9, 0);
      if (tier >= 1) M(greave, gm, kn, 0, -0.2, 0, 1, 1, 1, 0);
      const ft = pivot(kn, 0, -0.43, 0);
      M(rbox(0.1, 0.06, 0.24, 0.025), dleather, ft, 0, -0.025, 0.05, 1, 1, 1, 0.007);
      M(tor(0.07, 0.01, 4, 14), leather, ft, 0, 0.05, 0, 1, 1, 1, 0).rotation.x = Math.PI / 2;
      M(rbox(0.09, 0.05, 0.11, 0.02), skin, ft, 0, 0.012, 0.09, 1, 1, 1, 0);
      return { hp, kn, ft };
    };
    this.legL = mkLeg(1); this.legR = mkLeg(-1);
    this.weaponMount = pivot(this.armR.hand, 0, -0.02, 0.02);
    this.weaponMount.rotation.x = -Math.PI / 2 + 0.25;
    this.shieldMount = pivot(chest, 0.34, 0.22, 0.08);
    this.setWeapon(look.weapon || 'fists');
    this.setShield(look.shield || 'none');
    const sh = new THREE.Mesh(G('blob', () => new THREE.PlaneGeometry(1.2, 1.2)), new THREE.MeshBasicMaterial({ map: blobShadowTex(), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; root.add(sh); this.blob = sh;
    this.ph = 0; this.time = Math.random() * 10;
    this.fall = 0; this.fallDir = 1; this.fallSide = 0;
  }
  setWeapon(key) {
    this.weaponKey = key;
    this.weaponMount.clear();
    const w = buildWeapon(key);
    if (this.look.wskin && this._skinFn) this._skinFn(w, this.look.wskin);
    this.weaponMount.add(w); this.weaponObj = w;
  }
  setShield(key) {
    this.shieldKey = key;
    this.shieldMount.clear();
    if (WEAPONS[this.weaponKey]?.twoHand) key = 'none';
    this.shieldMount.add(buildShield(key, this.look.tunic));
    this.hasShield = key !== 'none';
  }
  setVisible(v) { this.root.visible = v; }
  animate(dt, a) {
    this.time += dt;
    const t = this.time;
    const L = this.legL, R = this.legR, AL = this.armL, AR = this.armR;
    const spd = a.speed || 0;
    this.ph += dt * (2.2 + spd * 1.7);
    const mv = Math.min(1, spd / 4.5);
    const s = Math.sin(this.ph), c = Math.cos(this.ph);
    this.chest.rotation.set(0, 0, 0); this.neck.rotation.set(0, 0, 0); this.head.rotation.set(0, 0, 0);
    this.hips.position.y = 0.98; this.hips.rotation.set(0, 0, 0);
    const leg = (Lg, ph, side) => {
      const sw = Math.sin(ph) * 0.75 * mv;
      Lg.hp.rotation.set(-sw, 0, side * 0.04);
      Lg.kn.rotation.x = Math.max(0, Math.cos(ph)) * 1.1 * mv + 0.06;
      Lg.ft.rotation.x = -Lg.kn.rotation.x * 0.4 + sw * 0.3;
    };
    leg(L, this.ph, 1); leg(R, this.ph + Math.PI, -1);
    this.hips.position.y = 0.98 - Math.abs(c) * 0.05 * mv - (a.combat ? 0.06 : 0);
    if (a.combat && mv < 0.3) {
      L.hp.rotation.x = -0.35; L.kn.rotation.x = 0.45; L.ft.rotation.x = -0.1;
      R.hp.rotation.x = 0.25; R.kn.rotation.x = 0.3; R.ft.rotation.x = -0.4;
    }
    this.chest.rotation.x = Math.sin(t * 2.1) * 0.025 + mv * 0.12;
    this.hips.rotation.y = s * 0.12 * mv;
    this.chest.rotation.y = -s * 0.18 * mv;
    const armSet = (A, sx, sz, ex) => { A.sh.rotation.set(sx, 0, sz); A.el.rotation.set(ex, 0, 0); A.hand.rotation.set(0, 0, 0); };
    armSet(AL, -s * 0.6 * mv * (this.hasShield ? 0.3 : 1), 0.14, -0.25 - mv * 0.3);
    armSet(AR, s * 0.6 * mv, -0.14, -0.25 - mv * 0.3);
    const fists = this.weaponKey === 'fists';
    if (a.combat) {
      if (fists) { armSet(AL, -1.1, 0.15, -1.6); armSet(AR, -1.1, -0.15, -1.6); this.head.rotation.x = 0.1; }
      else { armSet(AR, -0.55, -0.25, -1.05); armSet(AL, -0.5, 0.2, -1.2); }
    }
    const sm = this.shieldMount;
    if (this.hasShield) { sm.position.set(0.36, 0.24, 0.12); sm.rotation.set(0, 1.25, 0); }
    const k = a.k || 0;
    switch (a.state) {
      case 'wind': {
        const e = easeOut(k);
        if (fists) { armSet(AR, -1.2 + e * 0.4, -0.3, -2.2); this.chest.rotation.y = -0.4 * e; }
        else if (a.kind === 'spear') { armSet(AR, -0.9 + e * 0.6, -0.3, -0.5 + e * 0.3); this.chest.rotation.y = -0.45 * e; }
        else { armSet(AR, lerp(-0.55, -2.9, e), lerp(-0.25, -0.45, e), lerp(-1.05, -0.9, e)); this.chest.rotation.y = -0.5 * e; this.chest.rotation.x = -0.15 * e; }
        break;
      }
      case 'strike': {
        const e = easeOut(k);
        if (fists) { armSet(AR, lerp(-0.8, -1.6, e), -0.05, lerp(-2.2, -0.1, e)); this.chest.rotation.y = lerp(-0.4, 0.5, e); }
        else if (a.kind === 'spear') { armSet(AR, lerp(-0.3, -1.45, e), -0.05, lerp(-0.2, 0, e)); this.chest.rotation.y = lerp(-0.45, 0.35, e); this.hips.position.y -= 0.05 * e; }
        else { armSet(AR, lerp(-2.9, -0.15, e), lerp(-0.45, 0.25, e), lerp(-0.9, -0.15, e)); this.chest.rotation.y = lerp(-0.5, 0.55, e); this.chest.rotation.x = lerp(-0.15, 0.3, e); }
        L.hp.rotation.x = -0.55 * e; L.kn.rotation.x = 0.5 * e;
        break;
      }
      case 'recover': {
        const e = 1 - easeOut(k);
        if (fists) armSet(AR, -1.6 * e + -1.1 * (1 - e), -0.15, -0.1 * e - 1.6 * (1 - e));
        else { armSet(AR, lerp(-0.55, -0.15, e), lerp(-0.25, 0.25, e), lerp(-1.05, -0.15, e)); this.chest.rotation.y = 0.55 * e; this.chest.rotation.x = 0.3 * e; }
        break;
      }
      case 'throw': {
        if (k < 0.65) { const e = easeOut(k / 0.65); armSet(AR, lerp(-0.5, -2.7, e), -0.3, -0.6); this.chest.rotation.y = -0.55 * e; }
        else { const e = easeOut((k - 0.65) / 0.35); armSet(AR, lerp(-2.7, -0.9, e), -0.1, -0.1); this.chest.rotation.y = lerp(-0.55, 0.4, e); }
        break;
      }
      case 'slam': {
        if (k < 0.6) { const e = easeOut(k / 0.6); armSet(AR, lerp(-0.6, -3.0, e), -0.1, -0.4); armSet(AL, lerp(-0.6, -3.0, e), 0.1, -0.4); this.chest.rotation.x = -0.3 * e; }
        else { const e = easeOut((k - 0.6) / 0.4); armSet(AR, lerp(-3.0, -0.7, e), -0.1, -0.2); armSet(AL, lerp(-3.0, -0.7, e), 0.1, -0.2); this.chest.rotation.x = lerp(-0.3, 0.55, e); this.hips.position.y -= 0.18 * e; }
        break;
      }
      case 'kick': { const e = Math.sin(k * Math.PI); R.hp.rotation.x = -1.5 * e; R.kn.rotation.x = 0.9 * (1 - e) + 0.05; this.chest.rotation.x = -0.35 * e; break; }
      case 'hit': {
        const e = Math.sin(Math.min(1, k) * Math.PI);
        this.chest.rotation.x = -0.45 * e; this.head.rotation.x = -0.35 * e; this.chest.rotation.z = 0.15 * e * (a.hitSide || 1);
        armSet(AR, -0.3, -0.6 * e, -0.4); armSet(AL, -0.3, 0.6 * e, -0.4);
        break;
      }
      case 'stun': {
        this.chest.rotation.z = Math.sin(t * 5) * 0.18; this.head.rotation.z = Math.sin(t * 5 + 1) * 0.3; this.head.rotation.x = 0.3;
        armSet(AR, 0.1, -0.2, -0.2); armSet(AL, 0.1, 0.2, -0.2); this.hips.position.y -= 0.08;
        break;
      }
      case 'cast': { const e = Math.sin(Math.min(1, k) * Math.PI); armSet(AL, -1.5 * e - 0.2, 0.1, -0.1); this.chest.rotation.y = 0.3 * e; break; }
      case 'cheer': {
        armSet(AR, -2.9 + Math.sin(t * 6) * 0.15, -0.3, -0.3); armSet(AL, -2.9 + Math.cos(t * 6) * 0.15, 0.3, -0.3);
        this.hips.position.y += Math.abs(Math.sin(t * 6)) * 0.06;
        break;
      }
      case 'downed': {
        this.hips.position.y = 0.42; L.hp.rotation.x = -1.4; L.kn.rotation.x = 1.6; R.hp.rotation.x = -0.2; R.kn.rotation.x = 2.2;
        this.chest.rotation.x = 0.5; armSet(AR, -0.6, -0.2, -0.5); armSet(AL, -0.2, 0.4, -0.3); this.head.rotation.x = 0.4;
        break;
      }
    }
    if (a.blocking) {
      if (this.hasShield) { sm.position.set(0.1, 0.33, 0.42); sm.rotation.set(-0.05, 0.08, 0); armSet(AL, -1.15, -0.45, -1.1); }
      else if (fists) { armSet(AL, -1.3, -0.35, -2.0); armSet(AR, -1.3, 0.35, -2.0); this.head.rotation.x = 0.25; }
      else { armSet(AR, -1.25, 0.25, -1.1); this.weaponMount.rotation.z = 1.4; armSet(AL, -1.2, -0.3, -1.5); }
    } else this.weaponMount.rotation.z = 0;
    this.flapF.rotation.x = Math.min(0, Math.min(L.hp.rotation.x, R.hp.rotation.x)) * 0.8 + Math.sin(t * 3) * 0.03;
    this.flapB.rotation.x = Math.max(0, Math.max(L.hp.rotation.x, R.hp.rotation.x)) * 0.8;
    if (a.dead) {
      this.fall = Math.min(1, this.fall + dt * 2.6);
      const f = this.fall, ang = easeIn(f) * Math.PI / 2 * 0.97;
      this.body.rotation.set(-ang * this.fallDir, 0, ang * this.fallSide * 0.3);
      this.body.position.y = Math.sin(f * Math.PI) * 0.1;
      armSet(AR, -1.2 * f, -1.0 * f, -0.2); armSet(AL, -0.8 * f, 1.1 * f, -0.3);
      L.hp.rotation.x = -0.3 * f; R.hp.rotation.x = 0.15 * f; L.kn.rotation.x = 0.3 * f; R.kn.rotation.x = 0.5 * f;
      L.hp.rotation.z = 0.25 * f; R.hp.rotation.z = -0.2 * f;
      this.head.rotation.x = -0.3 * f * this.fallDir;
      this.blob.visible = false;
    } else { this.fall = 0; this.body.rotation.set(0, 0, 0); this.body.position.y = 0; this.blob.visible = true; }
    if (this.crestMesh) this.crestMesh.rotation.x = Math.sin(t * 3) * 0.04;
  }
}
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const easeIn = t => t * t;
