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
      // strip root motion translation on hips for in-place clips (keep vertical)
      Assets.ok = true; res(true);
    }, undefined, () => res(false));
  });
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
    const skinM = mat(look.skin);
    model.traverse(o => {
      if (o.isSkinnedMesh) {
        o.material = skinM; o.castShadow = true; o.frustumCulled = false;
        this.skinned = o;
        if (OUTLINES) { const ol = new THREE.SkinnedMesh(o.geometry, skinnedOutline()); ol.bind(o.skeleton, o.bindMatrix); ol.frustumCulled = false; o.parent.add(ol); }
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
    const b = this.bones, tier = look.armor | 0, A = ARMORS[tier], metal = tier >= 2;
    const tunic = mat(look.tunic), hairM = mat(look.hair ?? 0x2a1a10), skin = mat(look.skin);
    const armM = mat(look.armorTint ?? A.c, metal ? 0.75 : 0), armD = mat(A.m, metal ? 0.6 : 0), leather = mat(LEATHER), dleather = mat(DLEATHER);
    // bone-local frames: Y along bone, Z forward (approximately), X sideways
    // ---- head ----
    // replace the base mesh's plain head with Sandblade's sculpted head (follows the head bone)
    this.headPivot = new THREE.Group(); this.headPivot.position.copy(b.head.position); b.neck.add(this.headPivot);
    const hd = new THREE.Group(); hd.position.set(0, 0.075, 0.012); hd.scale.setScalar(0.8); this.headPivot.add(hd); this.headGear = hd;
    P(sph(0.125, 22, 16), skin, hd, 0, 0.01, 0, 0.93, 1.05, 1.0, 0.009);
    P(sph(0.1, 18, 12), skin, hd, 0, -0.058, 0.026, 0.92, 0.75, 0.95, 0);
    P(cyl(0.062, 0.07, 0.16, 14), skin, hd, 0, -0.12, -0.01, 1, 1, 1, 0.007);
    for (const s of [-1, 1]) P(sph(0.028, 8, 6), skin, hd, s * 0.114, 0.0, -0.005, 0.5, 1, 0.8, 0.005);
    const nose = P(cone(0.022, 0.055, 8), skin, hd, 0, -0.005, 0.125, 1, 1, 1, 0.004); nose.rotation.x = Math.PI / 2 + 0.35;
    const white = mat(0xf7f1e6), pupil = mat(0x1a120c);
    for (const s of [-1, 1]) {
      P(sph(0.021, 10, 8), white, hd, s * 0.045, 0.025, 0.1, 1, 0.75, 0.5, 0);
      P(sph(0.011, 8, 6), pupil, hd, s * 0.045, 0.024, 0.111, 1, 1, 0.5, 0);
      const br = P(rbox(0.052, 0.014, 0.018, 0.005), hairM, hd, s * 0.047, 0.058, 0.105, 1, 1, 1, 0); br.rotation.z = s * -0.2;
    }
    P(rbox(0.045, 0.008, 0.01, 0.003), mat(0x6a2a1a), hd, 0, -0.06, 0.113, 1, 1, 1, 0);
    if (look.beard) P(sph(0.1, 16, 12), hairM, hd, 0, -0.085, 0.03, 1.0, 0.62, 0.92, 0.008);
    if (tier === 0 && look.hairCap !== false) P(dome(0.13, Math.PI * 0.55), hairM, hd, 0, 0.012, -0.01, 0.97, 1.05, 1.03, 0.008);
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
    if (tier >= 3) for (let i = 0; i < 3; i++) P(cyl(0.066, 0.06, 0.06, 16), armM, b.upR, 0, 0.06 + i * 0.065, 0, 1, 1, 1, 0.005);
    // bracers
    for (const f of [b.foreL, b.foreR]) { P(cyl(0.052, 0.046, 0.12, 16), tier ? mat(A.m, metal ? 0.5 : 0) : leather, f, 0, 0.17, 0, 1, 1, 1, 0.005); P(tor(0.05, 0.007, 4, 16), dleather, f, 0, 0.13, 0, 1, 1, 1, 0).rotation.x = Math.PI / 2; }
    // greaves / sandal straps
    const gm = (tier >= 2 ? armM : leather).clone(); gm.side = THREE.DoubleSide;
    for (const s of [b.shinL, b.shinR]) {
      if (tier >= 1) P(cyl(0.07, 0.06, 0.25, 16, true, -1.35, 2.7), gm, s, 0, 0.2, 0.0, 1, 1, 1, 0);
      for (const y of [0.36, 0.4]) P(tor(0.05 - (y - 0.36) * 0.2, 0.007, 4, 16), leather, s, 0, y, 0, 1, 1, 1, 0).rotation.x = Math.PI / 2;
    }
    // weapon / shield mounts
    this.weaponMount = new THREE.Group(); b.handR.add(this.weaponMount);
    this.weaponMount.position.set(0.0, 0.075, 0.025);
    this.weaponMount.rotation.set(0, -Math.PI / 2, 0);
    this.shieldMount = new THREE.Group(); b.foreL.add(this.shieldMount);
    this.shieldMount.position.set(-0.07, 0.15, 0.0); this.shieldMount.rotation.set(0, -Math.PI / 2, 0);
    this.setWeapon(look.weapon || 'fists');
    this.setShield(look.shield || 'none');
  }
  setWeapon(key) {
    this.weaponKey = key; this.weaponMount.clear();
    const w = buildWeapon(key); if (this.look.wskin && this._skinFn) this._skinFn(w, this.look.wskin);
    w.scale.setScalar(1 / 1.1); this.weaponMount.add(w);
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
    if (a.dead) { this.play('Death01', 0.12, false, 1.15); }
    else if (st === 'wind') this.scrub(atkClip, k * imp, 0.1);
    else if (st === 'strike') this.scrub(atkClip, imp + k * 0.12);
    else if (st === 'recover') { this.scrub(atkClip, imp + 0.12 + k * (this.actions[atkClip].getClip().duration * 0.82 - imp - 0.12)); if (k > 0.97 && !this._alt) { this.punchAlt++; this._alt = true; } }
    else if (st === 'slam') this.scrub('Sword_Attack', k < 0.6 ? k / 0.6 * 0.5 : 0.5 + (k - 0.6) / 0.4 * 0.5);
    else if (st === 'throw' || st === 'cast') this.scrub('Spell_Simple_Shoot', k * 0.45);
    else if (st === 'hit') this.scrub(this._hitClip || 'Hit_Chest', k * 0.32, 0.05);
    else if (st === 'stun') this.scrub('Hit_Head', 0.12);
    else if (st === 'cheer') this.play('Dance_Loop', 0.3);
    else if (st === 'downed') this.play('Sitting_Idle_Loop', 0.3);
    else if (spd > 0.4) {
      if (spd < 2.6) this.play('Walk_Loop', 0.2, true, Math.max(0.6, spd / 1.6));
      else if (spd < 6.5) this.play('Jog_Fwd_Loop', 0.2, true, Math.max(0.7, spd / 4.2));
      else this.play('Sprint_Loop', 0.2, true, spd / 7);
    }
    else this.play(a.combat ? 'Sword_Idle' : 'Idle_Loop', 0.25);
    if (st !== 'recover') this._alt = false;
    if (st !== 'hit') this._hitClip = Math.random() < 0.5 ? 'Hit_Chest' : 'Hit_Head';
    this.mixer.update(dt);
    this.headPivot.quaternion.copy(this.bones.head.quaternion); this.bones.head.scale.setScalar(0.0001);
    // ----- procedural layers on top of the clip -----
    const b = this.bones;
    // grip: curl fingers on weapon hand (and both for fists)
    const curl = (side, amt) => { for (const f of this.fingers[side]) f.rotation.x += amt; for (const th of this.thumbs[side]) if (th) th.rotation.z += amt * 0.4 * (side === 'R' ? -1 : 1); };
    curl('R', 1.25); if (fists || this.hasShield) curl('L', 1.25);
    // shield block: raise left forearm in front of chest
    if (a.blocking && !a.dead) {
      if (this.hasShield || fists) {
        b.upL.rotation.x -= 1.0; b.upL.rotation.z -= 0.25; b.foreL.rotation.x -= 0.9;
        if (fists) { b.upR.rotation.x -= 1.0; b.upR.rotation.z += 0.25; b.foreR.rotation.x -= 0.9; }
      } else { b.upR.rotation.x -= 0.9; b.foreR.rotation.x -= 0.8; this.weaponMount.rotation.z = 1.3; }
    } else this.weaponMount.rotation.z = 0;
    if (st === 'stun') { b.spine.rotation.z += Math.sin(this.time * 5) * 0.15; b.head.rotation.z += Math.sin(this.time * 5 + 1) * 0.3; }
    // cloth sway
    if (this.flapF) { this.flapF.rotation.x = -Math.min(0.9, spd * 0.06) + Math.sin(this.time * 3) * 0.04; this.flapB.rotation.x = Math.min(0.9, spd * 0.06) + Math.sin(this.time * 3 + 1) * 0.04; }
    if (this.crestMesh) this.crestMesh.rotation.x = Math.sin(this.time * 3) * 0.05;
    this.blob.visible = !a.dead || this.time < 0;
  }
}
let _blob = null;
function blobTex() {
  if (_blob) return _blob;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(40,20,5,0.5)'); g.addColorStop(1, 'rgba(40,20,5,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return _blob = new THREE.CanvasTexture(c);
}
