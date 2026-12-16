// Skinned, animated gladiator built on a CC0 humanoid base (Quaternius Universal Animation Library)
// with Sandblade's own gear, faces, helmets, toon shading and ink outlines.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mat, addOutline, buildWeapon, buildShield, OUTLINES } from './char.js';
import { ARMORS, WEAPONS } from './data.js';

export const Assets = { gltf: null, clips: {}, ok: false };
export function loadAssets(url = 'assets/fighter.glb') {
  return new Promise(res => {
    new GLTFLoader().load(url, g => {
      Assets.gltf = g; for (const a of g.animations) Assets.clips[a.name] = a;
      g.scene.traverse(o => { if (o.isSkinnedMesh && !o.geometry.attributes.color) bakeBody(o); });
      // strip root motion translation on hips for in-place clips (keep vertical)
      Assets.ok = true; res(true);
    }, undefined, () => res(false));
  });
}


// Bake soft muscle definition + ambient occlusion into vertex colors (bind pose, model faces +Z, ~1.67m tall)
function bakeBody(mesh) {
  const g = mesh.geometry, p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3);
  const v = new THREE.Vector3(), nm = new THREE.Vector3();
  const gs = (d, w) => Math.exp(-(d * d) / (w * w));
  const band = (x, a, b, soft) => Math.min(1, Math.max(0, Math.min(x - a, b - x) / soft + 0.5));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.bindMatrix); nm.fromBufferAttribute(n, i);
    const x = v.x, y = v.y, z = v.z, ax = Math.abs(x);
    let k = 1.0;
    const front = band(z, 0.02, 0.4, 0.03), torso = band(ax, -1, 0.19, 0.03) * band(y, 0.92, 1.44, 0.03);
    // pectorals: lit upper mass, shadowed underline
    const pecY = 1.235 + 0.9 * (ax - 0.085) * (ax - 0.085);
    k += 0.07 * gs(ax - 0.085, 0.055) * gs(y - 1.29, 0.05) * front * torso;
    k -= 0.2 * gs(y - pecY, 0.022) * band(ax, 0.0, 0.17, 0.02) * front * torso;
    // sternum & linea alba
    k -= 0.14 * gs(x, 0.018) * band(y, 0.97, 1.36, 0.02) * front;
    // abs blocks
    for (const yl of [1.045, 1.105, 1.165]) k -= 0.1 * gs(y - yl, 0.016) * band(ax, -1, 0.075, 0.02) * front * torso;
    k += 0.05 * band(ax, 0.015, 0.07, 0.02) * band(y, 0.98, 1.2, 0.02) * front;
    // obliques / iliac V
    const vy = 0.9 + (ax - 0.04) * 1.6; k -= 0.16 * gs(y - vy, 0.025) * band(ax, 0.04, 0.15, 0.02) * front * band(y, 0.88, 1.1, 0.02);
    // navel, collarbones, neck pit
    k -= 0.25 * gs(x, 0.014) * gs(y - 1.0, 0.014) * front;
    k -= 0.12 * gs(y - (1.405 - ax * 0.1), 0.014) * band(ax, 0.02, 0.17, 0.02) * front;
    // back: spine groove & shoulder blades
    const back = band(-z, 0.02, 0.4, 0.03);
    k -= 0.15 * gs(x, 0.02) * band(y, 0.95, 1.42, 0.02) * back;
    k += 0.06 * gs(ax - 0.1, 0.05) * gs(y - 1.3, 0.06) * back;
    // armpits / crotch / inner thighs / under chin occlusion
    k -= 0.22 * gs(ax - 0.17, 0.035) * gs(y - 1.36, 0.05);
    k -= 0.25 * gs(x, 0.05) * gs(y - 0.84, 0.05);
    k -= 0.12 * band(ax, -1, 0.07, 0.02) * band(y, 0.45, 0.85, 0.05) * (1 - Math.abs(nm.x));
    k -= 0.18 * gs(y - 1.46, 0.025) * front * band(ax, -1, 0.06, 0.02);
    // knees & elbow creases, calves, deltoid split
    k -= 0.1 * gs(y - 0.5, 0.03) * band(ax, 0.05, 0.25, 0.02) * band(-z, 0.0, 0.4, 0.02);
    k += 0.06 * gs(y - 0.53, 0.03) * band(ax, 0.05, 0.25, 0.02) * front;
    k -= 0.08 * gs(y - 0.72, 0.05) * band(ax, 0.03, 0.2, 0.02) * (nm.x * Math.sign(x) < 0 ? 1 : 0);
    // hands/feet slightly darker & warmer for depth
    if (y < 0.12) k -= 0.08;
    // top-down light bias (subtle)
    k += nm.y * 0.04;
    k = 1 + (k - 1) * 1.7; k = Math.max(0.45, Math.min(1.15, k));
    // warm the shadows (subsurface feel)
    c[i * 3] = Math.min(1, k * 1.0 + (1 - k) * 0.12); c[i * 3 + 1] = k * 0.97; c[i * 3 + 2] = k * 0.95;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}
const skinMats = new Map();
function skinMat(color) {
  let m = skinMats.get(color);
  if (!m) { const c = new THREE.Color(color); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, Math.min(1, hsl.s * 1.25 + 0.05), hsl.l * 0.8); m = new THREE.MeshStandardMaterial({ color: c, vertexColors: true, roughness: 0.52, metalness: 0, envMapIntensity: 0.35 }); skinMats.set(color, m); }
  return m;
}

const san = n => THREE.PropertyBinding.sanitizeNodeName(n);
const LEATHER = 0x6a3e1c, DLEATHER = 0x45260f, BRONZE = 0xd0903f, GOLD = 0xf2c14e;
const geo = {};
const G = (k, f) => geo[k] || (geo[k] = f());

// skinned outline material
let skOutline = null;
function skinnedOutline() {
  if (skOutline) return skOutline;
  skOutline = new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { w: { value: 0.012 } },
    vertexShader: `#include <common>
      #include <skinning_pars_vertex>
      uniform float w;
      void main(){
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <skinning_vertex>
        transformed += normalize(objectNormal) * w;
        #include <project_vertex>
      }`,
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.08,0.045,0.025,1.0); }',
  });
  return skOutline;
}

function P(g, m, parent, x, y, z, sx = 1, sy = 1, sz = 1, ow = 0.008) {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; parent.add(o);
  if (ow) addOutline(o, ow / Math.max(0.35, Math.min(sx, sy, sz))); return o;
}
const sph = (r, a = 16, b = 12) => G('s' + r + a + b, () => new THREE.SphereGeometry(r, a, b));
const dome = (r, th) => G('d' + r + th, () => new THREE.SphereGeometry(r, 22, 12, 0, Math.PI * 2, 0, th));
const tor = (r, t, a = 6, b = 28) => G('t' + r + t + a + b, () => new THREE.TorusGeometry(r, t, a, b));
const rbox = (x, y, z, r) => G('r' + x + y + z + r, () => new RoundedBoxGeometry(x, y, z, 3, r));
const cyl = (a, b, h, s = 16, open = false, t0 = 0, tl = Math.PI * 2) => G(`c${a}|${b}|${h}|${s}|${open}|${t0}|${tl}`, () => new THREE.CylinderGeometry(a, b, h, s, 1, open, t0, tl));
const cone = (r, h, s = 8) => G('k' + r + h + s, () => new THREE.ConeGeometry(r, h, s));

// gameplay-phase timing inside clips (seconds): [impact time]
const IMPACT = { Sword_Attack: 0.5, Punch_Jab: 0.24, Punch_Cross: 0.32, Spell_Simple_Shoot: 0.18 };

export class Fighter3D {
  constructor(look) {
    this.look = look;
    const sc = (look.scale || 1) * 1.1;
    const root = this.root = new THREE.Group();
    const model = this.model = SkeletonUtils.clone(Assets.gltf.scene);
    model.scale.setScalar(sc);
    root.add(model);
    this.body = model; // for compatibility
    const skinM = this.skinM = skinMat(look.skin).clone();
    model.traverse(o => {
      if (o.isSkinnedMesh) {
        const isJoint = o.material.name === 'M_Joints';
        o.material = skinM; o.castShadow = true; o.frustumCulled = false;
        this.skinned = o;
        if (OUTLINES && !isJoint) { const ol = new THREE.SkinnedMesh(o.geometry, skinnedOutline()); ol.bind(o.skeleton, o.bindMatrix); ol.frustumCulled = false; o.parent.add(ol); }
      }
    });
    const B = n => model.getObjectByName(san(n));
    this.bones = {
      hips: B('DEF-hips'), spine: B('DEF-spine.001'), chest: B('DEF-spine.003'), neck: B('DEF-neck'), head: B('DEF-head'),
      handR: B('DEF-hand.R'), handL: B('DEF-hand.L'), foreL: B('DEF-forearm.L'), foreR: B('DEF-forearm.R'), upL: B('DEF-upper_arm.L'), upR: B('DEF-upper_arm.R'),
      shinL: B('DEF-shin.L'), shinR: B('DEF-shin.R'), thighL: B('DEF-thigh.L'), thighR: B('DEF-thigh.R'),
    };
    this.fingers = { L: [], R: [] };
    for (const s of ['L', 'R']) for (const f of ['f_index', 'f_middle', 'f_ring', 'f_pinky']) for (const i of ['01', '02', '03']) { const b = B(`DEF-${f}.${i}.${s}`); if (b) this.fingers[s].push(b); }
    this.thumbs = { L: [B('DEF-thumb.01.L'), B('DEF-thumb.02.L')], R: [B('DEF-thumb.01.R'), B('DEF-thumb.02.R')] };
    this.dress(look);
    // animation
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    for (const [n, c] of Object.entries(Assets.clips)) this.actions[n] = this.mixer.clipAction(c);
    this.cur = null; this.curName = '';
    this.fall = 0; this.fallDir = 1; this.fallSide = 0; this.time = Math.random() * 5; this.punchAlt = 0;
    const sh = new THREE.Mesh(G('blob', () => new THREE.PlaneGeometry(1.2, 1.2)), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; root.add(sh); this.blob = sh;
    this.play('Idle_Loop');
  }
  dress(look) {
    const b = this.bones, TT = look.tiers || { head: look.armor | 0, body: look.armor | 0, hands: look.armor | 0, feet: look.armor | 0 };
    let tier = TT.head | 0, A = ARMORS[tier], metal = tier >= 2;
    const skin = this.headSkin = this.skinM.clone(); skin.vertexColors = false; skin.color.multiplyScalar(0.97);
    const tunic = mat(look.tunic), hairM = mat(look.hair ?? 0x2a1a10);
    let armM = mat(look.armorTint ?? A.c, metal ? 0.75 : 0), armD = mat(A.m, metal ? 0.6 : 0); const leather = mat(LEATHER), dleather = mat(DLEATHER);
    const setTier = t => { tier = t | 0; A = ARMORS[tier]; metal = tier >= 2; armM = mat(look.armorTint ?? A.c, metal ? 0.75 : 0); armD = mat(A.m, metal ? 0.6 : 0); };
    // bone-local frames: Y along bone, Z forward (approximately), X sideways
    // ---- head ----
    // replace the base mesh's plain head with Sandblade's sculpted head (follows the head bone)
    this.headPivot = new THREE.Group(); this.headPivot.position.copy(b.head.position); b.neck.add(this.headPivot);
    const hd = new THREE.Group(); hd.position.set(0, 0.068, 0.012); hd.scale.setScalar(0.72); this.headPivot.add(hd); this.headGear = hd;
    P(sph(0.125, 22, 16), skin, hd, 0, 0.01, 0, 0.93, 1.05, 1.0, 0.009);
    P(sph(0.1, 18, 12), skin, hd, 0, -0.058, 0.026, 0.92, 0.75, 0.95, 0);
    P(cyl(0.062, 0.07, 0.16, 14), skin, hd, 0, -0.12, -0.01, 1, 1, 1, 0.007);
    for (const s of [-1, 1]) P(sph(0.028, 8, 6), skin, hd, s * 0.114, 0.0, -0.005, 0.5, 1, 0.8, 0.005);
    const nose = P(cone(0.022, 0.055, 8), skin, hd, 0, -0.005, 0.125, 1, 1, 1, 0.004); nose.rotation.x = Math.PI / 2 + 0.35;
    const white = mat(0xf7f1e6), pupil = mat(0x1a120c);
    for (const s of [-1, 1]) {
      P(sph(0.017, 12, 8), white, hd, s * 0.043, 0.022, 0.104, 1, 0.62, 0.45, 0);
      P(sph(0.0085, 10, 8), pupil, hd, s * 0.043, 0.021, 0.111, 1, 1, 0.5, 0);
      const lid = P(sph(0.019, 12, 6), skin, hd, s * 0.043, 0.03, 0.101, 1, 0.45, 0.55, 0);
      const br = P(rbox(0.046, 0.01, 0.014, 0.004), hairM, hd, s * 0.046, 0.052, 0.108, 1, 1, 1, 0); br.rotation.z = s * -0.15;
    }
    P(rbox(0.04, 0.007, 0.009, 0.003), mat(0x8a4234), hd, 0, -0.062, 0.112, 1, 1, 1, 0);
    if (look.beard) { const bm = hairM; P(sph(0.1, 18, 12), bm, hd, 0, -0.082, 0.035, 0.98, 0.56, 0.9, 0); P(rbox(0.06, 0.012, 0.012, 0.005), bm, hd, 0, -0.045, 0.116, 1, 1, 1, 0); }
    if (tier === 0 && look.hairCap !== false) { P(dome(0.127, Math.PI * 0.44), hairM, hd, 0, 0.03, -0.016, 0.95, 0.95, 1.02, 0); P(sph(0.12, 16, 10), hairM, hd, 0, 0.0, -0.035, 0.95, 0.95, 0.85, 0); for (const sd of [-1, 1]) P(rbox(0.012, 0.05, 0.03, 0.005), hairM, hd, sd * 0.113, 0.0, 0.035, 1, 1, 1, 0); }
    if (tier >= 1) {
      P(dome(0.142, Math.PI * 0.53), tier === 1 ? leather : armM, hd, 0, 0.012, -0.005, 0.98, 1.05, 1.05, 0.009);
      P(tor(0.138, 0.016), tier === 1 ? dleather : armD, hd, 0, 0.02, -0.005, 0.98, 1.05, 1, 0).rotation.x = Math.PI / 2;
      if (tier >= 2) {
        P(cyl(0.18, 0.19, 0.016, 26), armD, hd, 0, 0.012, -0.035, 1, 1, 0.92, 0.006);
        const crest = this.crestMesh = new THREE.Group(); crest.position.set(0, 0.13, -0.01); hd.add(crest);
        const cm = mat(look.crest ?? 0xd22222), big = tier >= 4 ? 1.35 : 1;
        for (let i = 0; i < 9; i++) { const a = -1.25 + i * 0.31; P(sph(0.045 * big, 10, 8), cm, crest, 0, Math.cos(a) * 0.06 * big + 0.04, Math.sin(a) * 0.16 * big, 0.55, 1.3, 1.0, 0.006); }
        P(rbox(0.02, 0.05, 0.3 * big, 0.008), armD, crest, 0, 0, 0, 1, 1, 1, 0);
      }
      if (tier >= 3) {
        const cm2 = armM.clone(); cm2.side = THREE.DoubleSide;
        for (const s of [-1, 1]) { const ch = P(cyl(0.138, 0.118, 0.13, 12, true, -0.45, 0.9), cm2, hd, 0, -0.05, 0, 1, 1, 1, 0); ch.rotation.y = s * 1.05; }
        P(rbox(0.022, 0.09, 0.02, 0.006), armD, hd, 0, 0.03, 0.142, 1, 1, 1, 0.005);
      }
    }
    setTier(TT.body);
    // ---- hips: belt + loincloth ----
    const hp = new THREE.Group(); hp.position.set(0, 0.0, 0.0); b.hips.add(hp);
    P(tor(0.155, 0.028, 8, 30), leather, hp, 0, 0.06, 0.01, 1.0, 1, 0.78).rotation.x = Math.PI / 2;
    P(rbox(0.06, 0.055, 0.028, 0.01), mat(tier >= 4 ? GOLD : BRONZE, 0.7), hp, 0, 0.06, 0.135, 1, 1, 1, 0.005);
    P(sph(0.16, 18, 12), tunic, hp, 0, -0.02, 0.0, 1.03, 0.62, 0.82, 0.006);
    const flapG = G('flap3', () => { const s = new THREE.Shape(); s.moveTo(-0.095, 0); s.lineTo(0.095, 0); s.lineTo(0.07, -0.3); s.quadraticCurveTo(0, -0.34, -0.07, -0.3); s.lineTo(-0.095, 0); return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 1 }); });
    this.flapF = new THREE.Group(); this.flapF.position.set(0, 0.04, 0.12); hp.add(this.flapF); P(flapG, tunic, this.flapF, 0, 0, 0, 1, 1, 1, 0.006);
    this.flapB = new THREE.Group(); this.flapB.position.set(0, 0.04, -0.13); hp.add(this.flapB); P(flapG, tunic, this.flapB, 0, 0, -0.012, 1.1, 1, 1, 0.006);
    if (tier >= 2) for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.3; const st = P(rbox(0.045, 0.19, 0.012, 0.005), dleather, hp, Math.sin(a) * 0.165, -0.06, Math.cos(a) * 0.13, 1, 1, 1, 0.004); st.rotation.y = a; }
    // ---- chest armor ----
    const ch = new THREE.Group(); b.chest.add(ch);
    if (tier === 1) {
      const s1 = P(rbox(0.045, 0.52, 0.018, 0.007), leather, ch, 0, -0.08, 0.12, 1, 1, 1, 0.005); s1.rotation.z = 0.6;
      const s2 = P(rbox(0.045, 0.52, 0.018, 0.007), leather, ch, 0, -0.08, -0.1, 1, 1, 1, 0.005); s2.rotation.z = -0.6;
    }
    if (tier >= 2) {
      P(sph(0.19, 20, 14), armM, ch, 0, -0.04, 0.012, 1.08, 1.05, 0.78, 0.008);
      P(tor(0.165, 0.022, 6, 26), armD, ch, 0, -0.2, 0.01, 1.08, 1, 0.78, 0).rotation.x = Math.PI / 2;
      if (tier >= 4) P(cyl(0.05, 0.05, 0.018, 18), mat(0xfff0b0, 0.8, 0x553300), ch, 0, -0.02, 0.16, 1, 1, 1, 0.004).rotation.x = Math.PI / 2;
    }
    if (tier >= 1) {
      // pauldron on left shoulder (attached to upper arm L)
      const pa = P(dome(0.095, Math.PI * 0.5), tier === 1 ? leather : armM, b.upL, 0, 0.03, 0, 1.1, 0.75, 1.1, 0.006); pa.rotation.x = Math.PI;
    }
    setTier(TT.hands);
    // bracers
    if (tier >= 3) for (let i = 0; i < 3; i++) P(cyl(0.066, 0.06, 0.06, 16), armM, b.upR, 0, 0.06 + i * 0.065, 0, 1, 1, 1, 0.005);
    for (const f of [b.foreL, b.foreR]) { P(cyl(0.052, 0.046, 0.12, 16), tier ? mat(A.m, metal ? 0.5 : 0) : leather, f, 0, 0.17, 0, 1, 1, 1, 0.005); P(tor(0.05, 0.007, 4, 16), dleather, f, 0, 0.13, 0, 1, 1, 1, 0).rotation.x = Math.PI / 2; }
    setTier(TT.feet);
    // greaves / sandal straps
    const gm = (tier >= 2 ? armM : leather).clone(); gm.side = THREE.DoubleSide;
    for (const s of [b.shinL, b.shinR]) {
      if (tier >= 1) P(cyl(0.07, 0.06, 0.25, 16, true, -1.35, 2.7), gm, s, 0, 0.2, 0.0, 1, 1, 1, 0);
      for (const y of [0.36, 0.4]) P(tor(0.05 - (y - 0.36) * 0.2, 0.007, 4, 16), leather, s, 0, y, 0, 1, 1, 1, 0).rotation.x = Math.PI / 2;
    }
    // wrist wraps (fasciae), arm band, baldric strap, sandal laces
    for (const h of [b.handL, b.handR]) for (let i = 0; i < 3; i++) P(tor(0.036 + i * 0.002, 0.009, 5, 18), i % 2 ? dleather : mat(0xd9c7a3), h, 0, -0.01 - i * 0.017, 0, 1, 0.9, 1, 0).rotation.x = Math.PI / 2;
    P(tor(0.058, 0.01, 5, 20), tier >= 3 ? armD : mat(BRONZE, 0.6), b.upL, 0, 0.17, 0, 1, 1, 1, 0).rotation.x = Math.PI / 2;
    if (tier < 2) { const bal = P(rbox(0.045, 0.62, 0.016, 0.006), leather, b.chest, 0, -0.02, 0, 1, 1, 1, 0.004); bal.position.set(0, -0.06, 0.125); bal.rotation.z = -0.65; const bal2 = P(rbox(0.045, 0.62, 0.016, 0.006), leather, b.chest, 0, -0.06, -0.11, 1, 1, 1, 0.004); bal2.rotation.z = 0.65; }
    for (const sb of [b.shinL, b.shinR]) for (let i = 0; i < 4; i++) { const l = P(rbox(0.11, 0.008, 0.008, 0.003), leather, sb, 0, 0.27 + i * 0.035, 0.035, 1, 1, 1, 0); l.rotation.y = (i % 2 ? 0.5 : -0.5); }
    // weapon / shield mounts
    this.weaponMount = new THREE.Group(); b.handR.add(this.weaponMount);
    this.weaponMount.position.set(0.0, 0.07, 0.02);
    // blade perpendicular to the fingers, pointing forward out of the fist
    this.weaponMount.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.4, 0, 0.92).normalize());
    this._wq = this.weaponMount.quaternion.clone();
    this.shieldMount = new THREE.Group(); b.foreL.add(this.shieldMount);
    const sn = new THREE.Vector3(-0.66, 0, -0.75).normalize();
    this.shieldMount.position.set(sn.x * 0.06, 0.15, sn.z * 0.06); this.shieldMount.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sn);
    this.setWeapon(look.weapon || 'fists');
    this.setShield(look.shield || 'none');
  }
  setWeapon(key) {
    this.weaponKey = key; this.weaponMount.clear();
    const w = buildWeapon(key); if (this.look.wskin && this._skinFn) this._skinFn(w, this.look.wskin);
    w.scale.setScalar(1 / 1.1); this.weaponMount.add(w);
    this.weaponLen = { club: 0.75, gladius: 0.62, spatha: 0.9, sunblade: 0.98, axe: 0.85, mace: 0.65, spear: 1.75, hammer: 1.05 }[key] || 0;
    if (!this.trail && key !== 'fists') this.trail = new Trail(WEAPONS[key]?.glow ? 0xffb050 : 0xfff2d0);
  }
  setShield(key) {
    this.shieldMount.clear();
    if (WEAPONS[this.weaponKey]?.twoHand) key = 'none';
    const s = buildShield(key, this.look.tunic); s.scale.setScalar(0.9 / 1.1); this.shieldMount.add(s);
    this.hasShield = key !== 'none';
  }
  setVisible(v) { this.root.visible = v; }
  play(name, fade = 0.18, loop = true, ts = 1) {
    if (this.curName === name) { this.cur.timeScale = ts; return this.cur; }
    const next = this.actions[name]; if (!next) return this.cur;
    next.reset(); next.enabled = true; next.paused = false; next.timeScale = ts;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); next.clampWhenFinished = !loop;
    next.setEffectiveWeight(1); next.play();
    if (this.cur && fade > 0) this.cur.crossFadeTo(next, fade, false); else if (this.cur) this.cur.stop();
    this.cur = next; this.curName = name; return next;
  }
  // drive a one-shot clip by gameplay phase: phase 0..1 within [t0,t1] of clip time
  scrub(name, t, fade = 0.08) {
    const a = this.play(name, fade, false, 1);
    a.paused = true; a.time = Math.min(a.getClip().duration - 0.001, Math.max(0, t));
  }
  animate(dt, a) {
    this.time += dt;
    const fists = this.weaponKey === 'fists';
    const atkClip = fists ? (this.punchAlt % 2 ? 'Punch_Cross' : 'Punch_Jab') : 'Sword_Attack';
    const imp = IMPACT[atkClip];
    const st = a.state, k = Math.max(0, Math.min(1, a.k || 0)), spd = a.speed || 0;
    if (st === 'fly') { this.scrub('Death01', 0.35 + Math.sin(this.time * 9) * 0.05, 0.06); }
    else if (st === 'lie') { this.scrub('Death01', this.actions.Death01.getClip().duration - 0.05, 0.15); }
    else if (st === 'getup') { this.scrub('Death01', (1 - k) * (this.actions.Death01.getClip().duration - 0.05), 0.05); }
    else if (a.dead) { this.play('Death01', 0.12, false, 1.15); }
    else if (st === 'wind') this.scrub(atkClip, k * imp, 0.1);
    else if (st === 'strike') this.scrub(atkClip, imp + k * 0.12);
    else if (st === 'recover') { this.scrub(atkClip, imp + 0.12 + k * (this.actions[atkClip].getClip().duration * 0.82 - imp - 0.12)); if (k > 0.97 && !this._alt) { this.punchAlt++; this._alt = true; } }
    else if (st === 'slam') this.scrub('Sword_Attack', k < 0.6 ? k / 0.6 * 0.5 : 0.5 + (k - 0.6) / 0.4 * 0.5);
    else if (st === 'throw' || st === 'cast') this.scrub('Spell_Simple_Shoot', k * 0.45);
    else if (st === 'hit') this.scrub(this._hitClip || 'Hit_Chest', k * 0.32, 0.05);
    else if (st === 'stun') this.scrub('Hit_Head', 0.12);
    else if (st === 'roll') this.scrub('Roll', k * 1.3, 0.08);
    else if (st === 'cheer') this.play('Dance_Loop', 0.3);
    else if (st === 'downed') this.play('Sitting_Idle_Loop', 0.3);
    else if (spd > 0.4) {
      if (spd < 2.6) this.play('Walk_Loop', 0.2, true, Math.max(0.6, spd / 1.6));
      else if (spd < 6.5) this.play('Jog_Fwd_Loop', 0.2, true, Math.max(0.7, spd / 4.2));
      else this.play('Sprint_Loop', 0.2, true, spd / 7);
    }
    else this.play(a.combat ? 'Sword_Idle' : 'Idle_Loop', 0.25);
    // directional locomotion: walk backwards / twist hips toward move direction while the chest keeps facing the target
    let twist = 0;
    if (spd > 0.4 && !a.dead && (st === '' || st === undefined || st === 'chase' || st === 'circle')) {
      const rel = a.moveRel || 0;
      if (Math.abs(rel) > 2.2) { if (this.cur) this.cur.timeScale = -Math.abs(this.cur.timeScale) * 0.9; }
      else twist = Math.max(-1.1, Math.min(1.1, rel * 0.85));
    }
    this._twist = (this._twist || 0) + (twist - (this._twist || 0)) * Math.min(1, dt * 8);
    if (st !== 'recover') this._alt = false;
    if (st !== 'hit') this._hitClip = Math.random() < 0.5 ? 'Hit_Chest' : 'Hit_Head';
    this.mixer.update(dt);
    this.headPivot.quaternion.copy(this.bones.head.quaternion); this.bones.head.scale.setScalar(0.0001);
    // ----- procedural layers on top of the clip -----
    const b = this.bones;
    if (Math.abs(this._twist) > 0.01) { b.hips.rotation.y += this._twist; b.spine.rotation.y -= this._twist * 0.55; b.chest.rotation.y -= this._twist * 0.45; }
    // hit flash
    if (a.hitFlash > 0) { this.skinM.emissive.setRGB(a.hitFlash * 0.6, a.hitFlash * 0.12, a.hitFlash * 0.08); this.headSkin.emissive.copy(this.skinM.emissive); } else if (this.skinM.emissive.r) { this.skinM.emissive.setRGB(0, 0, 0); this.headSkin.emissive.setRGB(0, 0, 0); }
    // weapon trail
    if (this.trail) this.trail.update(this, dt, (st === 'strike' || (st === 'wind' && k > 0.85) || (st === 'recover' && k < 0.25)) && !a.dead && this.weaponKey !== 'fists');
    // grip: curl fingers on weapon hand (and both for fists)
    const curl = (side, amt) => { for (const f of this.fingers[side]) f.rotation.x += amt; for (const th of this.thumbs[side]) if (th) th.rotation.z += amt * 0.4 * (side === 'R' ? -1 : 1); };
    curl('R', 1.25); if (fists || this.hasShield) curl('L', 1.25);
    // shield block: raise left forearm in front of chest
    if (a.blocking && !a.dead) {
      if (this.hasShield || fists) {
        b.upL.rotation.x -= 1.0; b.upL.rotation.z -= 0.25; b.foreL.rotation.x -= 0.9;
        if (fists) { b.upR.rotation.x -= 1.0; b.upR.rotation.z += 0.25; b.foreR.rotation.x -= 0.9; }
      } else { b.upR.rotation.x -= 0.9; b.foreR.rotation.x -= 0.8; }
    }
    if (st === 'fly') { const tt = this.time * 14; b.upL.rotation.x += Math.sin(tt) * 0.9; b.upR.rotation.x += Math.cos(tt * 1.1) * 0.9; b.thighL.rotation.x += Math.sin(tt * 0.9 + 1) * 0.7; b.thighR.rotation.x += Math.cos(tt * 1.2) * 0.7; b.foreL.rotation.x -= 0.6; b.foreR.rotation.x -= 0.6; }
    if (st === 'stun') { b.spine.rotation.z += Math.sin(this.time * 5) * 0.15; b.head.rotation.z += Math.sin(this.time * 5 + 1) * 0.3; }
    // cloth sway
    if (this.flapF) { this.flapF.rotation.x = -Math.min(0.9, spd * 0.06) + Math.sin(this.time * 3) * 0.04; this.flapB.rotation.x = Math.min(0.9, spd * 0.06) + Math.sin(this.time * 3 + 1) * 0.04; }
    if (this.crestMesh) this.crestMesh.rotation.x = Math.sin(this.time * 3) * 0.05;
    this.blob.visible = !a.dead || this.time < 0;
  }
}
export const fxRoot = new THREE.Group();
const _tA = new THREE.Vector3(), _tB = new THREE.Vector3();
export class Trail {
  constructor(color = 0xfff2d0, len = 12) {
    this.n = len; this.pts = []; this.alive = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(len * 2 * 3); this.alpha = new Float32Array(len * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(this.alpha, 1));
    const idx = []; for (let i = 0; i < len - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) } },
      vertexShader: 'attribute float a; varying float va; void main(){ va=a; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; varying float va; void main(){ gl_FragColor=vec4(c*va, va); }' }));
    this.mesh.frustumCulled = false; fxRoot.add(this.mesh);
  }
  update(f, dt, active) {
    const len = f.weaponLen || 0.7;
    f.weaponMount.updateWorldMatrix(true, false);
    _tA.set(0, 0, len * 0.3).applyMatrix4(f.weaponMount.matrixWorld); _tB.set(0, 0, len).applyMatrix4(f.weaponMount.matrixWorld);
    if (active) { this.pts.unshift([_tA.clone(), _tB.clone(), 1]); this.alive = 0.25; }
    else this.alive -= dt;
    for (const p of this.pts) p[2] -= dt * 4.5;
    this.pts = this.pts.filter(p => p[2] > 0).slice(0, this.n);
    const m = this.pts.length; this.mesh.visible = m > 1;
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[Math.min(i, m - 1)]; if (!p) break;
      const fade = i < m ? Math.max(0, p[2]) * (1 - i / this.n) * 0.55 : 0;
      this.pos.set([p[0].x, p[0].y, p[0].z], i * 6); this.pos.set([p[1].x, p[1].y, p[1].z], i * 6 + 3);
      this.alpha[i * 2] = fade * 0.2; this.alpha[i * 2 + 1] = fade;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.a.needsUpdate = true;
  }
  dispose() { fxRoot.remove(this.mesh); this.mesh.geometry.dispose(); }
}
let _blob = null;
function blobTex() {
  if (_blob) return _blob;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(40,20,5,0.5)'); g.addColorStop(1, 'rgba(40,20,5,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return _blob = new THREE.CanvasTexture(c);
}
