// The Sunfall Colosseum — procedural arena
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mat } from './char.js';

export const ARENA_R = 25.5;
const WALL_R = 27;

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const rr = (a, b) => a + Math.random() * (b - a);

function sandTex() {
  return canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = '#d9b47a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = rr(-28, 22) | 0; x.fillStyle = `rgba(${200 + v},${168 + v},${112 + v},${rr(.25, .6)})`;
      x.fillRect(rr(0, w), rr(0, h), rr(1, 3), rr(1, 3));
    }
    x.globalAlpha = 0.07; x.strokeStyle = '#7a5a30'; x.lineWidth = 2;
    for (let i = 0; i < 40; i++) { x.beginPath(); const y = rr(0, h); x.moveTo(0, y); x.bezierCurveTo(w * .3, y + rr(-30, 30), w * .7, y + rr(-30, 30), w, y); x.stroke(); }
    x.globalAlpha = 1;
  }, [10, 10]);
}
function stoneTex(base = [176, 140, 100]) {
  return canvasTex(512, 256, (x, w, h) => {
    x.fillStyle = `rgb(${base[0] - 40},${base[1] - 40},${base[2] - 40})`; x.fillRect(0, 0, w, h);
    const bh = 32; for (let r = 0; r < h / bh; r++) {
      const off = r % 2 ? 0 : 32; for (let c = -1; c < w / 64 + 1; c++) {
        const v = rr(-18, 18) | 0; x.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v})`;
        x.fillRect(c * 64 + off + 2, r * bh + 2, 60, bh - 4);
        x.fillStyle = 'rgba(255,240,210,.08)'; x.fillRect(c * 64 + off + 2, r * bh + 2, 60, 4);
        x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(c * 64 + off + 2, r * bh + bh - 6, 60, 4);
      }
    }
    for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(0,0,0,${rr(0, .12)})`; x.fillRect(rr(0, w), rr(0, h), rr(1, 4), rr(1, 4)); }
  }, null);
}
function bannerTex(col, trim) {
  return canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = col; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w, h - 40); x.lineTo(w / 2, h); x.lineTo(0, h - 40); x.closePath(); x.fill();
    x.strokeStyle = trim; x.lineWidth = 8; x.beginPath(); x.moveTo(8, 0); x.lineTo(8, h - 44); x.lineTo(w / 2, h - 10); x.lineTo(w - 8, h - 44); x.lineTo(w - 8, 0); x.stroke();
    // sun & sword sigil
    x.fillStyle = trim; x.beginPath(); x.arc(w / 2, 92, 26, 0, Math.PI * 2); x.fill();
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; x.save(); x.translate(w / 2, 92); x.rotate(a); x.fillRect(-3, -44, 6, 12); x.restore(); }
    x.fillStyle = col; x.fillRect(w / 2 - 4, 58, 8, 80); x.fillRect(w / 2 - 16, 120, 32, 7);
    x.fillStyle = trim; x.fillRect(w / 2 - 2, 60, 4, 60);
  }, null);
}

export class World {
  constructor(scene, quality) {
    this.scene = scene; this.q = quality;
    this.colliders = []; this.hazards = []; this.gates = []; this.torches = [];
    this.time = 0; this.excite = 0;
    this.build();
  }
  build() {
    const S = this.scene;
    // sky dome
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { sun: { value: new THREE.Vector3(-0.5, 0.55, -0.7).normalize() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vP; uniform vec3 sun;
        void main(){ float h = vP.y; vec3 top=vec3(.18,.42,.82), mid=vec3(.45,.66,.92), hor=vec3(.98,.86,.68);
        vec3 c = mix(hor, mid, smoothstep(0.,.25,h)); c = mix(c, top, smoothstep(.2,.85,h));
        float d = max(dot(normalize(vP), sun),0.); c += vec3(1.,.8,.5)*pow(d,6.)*.35 + vec3(1.,.95,.8)*pow(d,500.)*2.5;
        gl_FragColor = vec4(c,1.); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), skyMat); S.add(this.sky);
    // clouds
    const cloudT = canvasTex(256, 128, (x, w, h) => {
      for (let i = 0; i < 26; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); x.save(); x.translate(rr(50, 206), rr(50, 80)); x.scale(rr(30, 60), rr(18, 30)); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore(); }
    });
    for (let i = 0; i < 9; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudT, transparent: true, depthWrite: false, fog: false, opacity: rr(.5, .9) }));
      const a = rr(0, Math.PI * 2), d = rr(200, 300); sp.position.set(Math.cos(a) * d, rr(70, 130), Math.sin(a) * d); sp.scale.set(rr(120, 200), rr(50, 70), 1); S.add(sp);
    }
    // lights
    S.add(new THREE.HemisphereLight(0xcfe4ff, 0xb08a5a, 1.5));
    const sun = this.sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
    sun.position.set(-26, 44, -34);
    if (this.q >= 1) {
      sun.castShadow = true; sun.shadow.mapSize.set(this.q >= 2 ? 2048 : 1024, this.q >= 2 ? 2048 : 1024);
      const c = sun.shadow.camera; c.left = -34; c.right = 34; c.top = 34; c.bottom = -34; c.near = 1; c.far = 120;
      sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    }
    S.add(sun); S.add(sun.target);
    S.fog = new THREE.Fog(0xd8e4ee, 80, 260);

    // sand floor
    const sand = new THREE.Mesh(new THREE.CircleGeometry(WALL_R + 0.5, 64), new THREE.MeshLambertMaterial({ map: sandTex() }));
    sand.rotation.x = -Math.PI / 2; sand.receiveShadow = true; S.add(sand);
    // central emblem ring in sand (darker raked circle)
    const ringT = canvasTex(512, 512, (x, w, h) => {
      x.translate(w / 2, h / 2); x.strokeStyle = 'rgba(110,70,30,.35)'; x.lineWidth = 10; x.beginPath(); x.arc(0, 0, 230, 0, 7); x.stroke();
      x.lineWidth = 4; x.beginPath(); x.arc(0, 0, 200, 0, 7); x.stroke();
      for (let i = 0; i < 16; i++) { x.save(); x.rotate(i / 16 * Math.PI * 2); x.fillStyle = 'rgba(110,70,30,.3)'; x.beginPath(); x.moveTo(0, -195); x.lineTo(10, -160); x.lineTo(-10, -160); x.fill(); x.restore(); }
    });
    const emb = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshLambertMaterial({ map: ringT, transparent: true, depthWrite: false }));
    emb.rotation.x = -Math.PI / 2; emb.position.y = 0.01; emb.receiveShadow = true; S.add(emb);

    // arena wall (inner face) with gates
    const stoneT = stoneTex(); stoneT.wrapS = stoneT.wrapT = THREE.RepeatWrapping; stoneT.repeat.set(24, 2);
    const wallMat = new THREE.MeshLambertMaterial({ map: stoneT });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(WALL_R, WALL_R, 4.2, 96, 1, true), wallMat);
    wall.material.side = THREE.BackSide; wall.position.y = 2.1; wall.receiveShadow = true; S.add(wall);
    // coping on top of wall
    const cop = new THREE.Mesh(new THREE.TorusGeometry(WALL_R + 0.25, 0.35, 4, 96), mat(0xcfae84));
    cop.rotation.x = Math.PI / 2; cop.position.y = 4.25; S.add(cop);
    // base trim
    const trim = new THREE.Mesh(new THREE.TorusGeometry(WALL_R - 0.05, 0.25, 4, 96), mat(0x8a6a48));
    trim.rotation.x = Math.PI / 2; trim.position.y = 0.15; S.add(trim);

    // gates
    const gateAngles = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
    const darkM = new THREE.MeshBasicMaterial({ color: 0x0d0704 });
    const ironM = mat(0x3b3631, 0.6);
    for (const a of gateAngles) {
      const g = new THREE.Group(); g.position.set(Math.cos(a) * (WALL_R - 0.05), 0, Math.sin(a) * (WALL_R - 0.05)); g.rotation.y = -a - Math.PI / 2; S.add(g);
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.4), darkM); hole.position.set(0, 1.7, 0.02); g.add(hole);
      const archTop = new THREE.Mesh(new THREE.CircleGeometry(1.6, 16, 0, Math.PI), darkM); archTop.position.set(0, 3.4, 0.02); g.add(archTop);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.25, 4, 16, Math.PI), mat(0xbf9a6c)); frame.position.set(0, 3.4, 0.08); g.add(frame);
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.4, 0.5), mat(0xbf9a6c)); p.position.set(s * 1.75, 1.7, 0.08); p.castShadow = true; g.add(p);
        // torch
        const th = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.5, 6), mat(0x3a2414)); th.position.set(s * 2.4, 2.6, 0.25); th.rotation.x = 0.3; g.add(th);
        const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex(), color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
        fl.position.set(s * 2.4, 3.0, 0.34); fl.scale.set(0.6, 0.9, 1); g.add(fl); this.torches.push(fl);
      }
      // portcullis
      const port = new THREE.Group(); port.position.set(0, 0, 0.12); g.add(port);
      for (let i = -5; i <= 5; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 4.9, 0.07), ironM); b.position.set(i * 0.29, 2.45, 0); port.add(b); }
      for (let j = 0; j < 6; j++) { const b = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.07, 0.07), ironM); b.position.set(0, 0.4 + j * 0.8, 0); port.add(b); }
      for (let i = -5; i <= 5; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 4), ironM); sp.position.set(i * 0.29, -0.08, 0); sp.rotation.x = Math.PI; port.add(sp); }
      this.gates.push({ a, g, port, open: 0, target: 0, pos: new THREE.Vector3(Math.cos(a) * (WALL_R - 1.5), 0, Math.sin(a) * (WALL_R - 1.5)) });
    }
    // banners on the wall between gates
    const bT = [bannerTex('#156a6a', '#f2c14e'), bannerTex('#7a1c1c', '#f2c14e'), bannerTex('#2b2b2b', '#e9e3d2')];
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) / 12 * Math.PI * 2 + Math.PI / 4 * 0;
      if (gateAngles.some(g => Math.abs(angDiff(g, a)) < 0.2)) continue;
      const b = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.6), new THREE.MeshLambertMaterial({ map: bT[i % 3], transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
      b.position.set(Math.cos(a) * (WALL_R - 0.08), 2.85, Math.sin(a) * (WALL_R - 0.08)); b.lookAt(0, 2.85, 0); S.add(b);
      // shields decoration
      const sd = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 12), mat(i % 2 ? 0xc98b3c : 0x9aa3ad, 0.6));
      const a2 = a + 0.26; sd.position.set(Math.cos(a2) * (WALL_R - 0.1), 2.6, Math.sin(a2) * (WALL_R - 0.1)); sd.lookAt(0, 2.6, 0); sd.rotateX(Math.PI / 2); S.add(sd);
    }

    // stands (stepped ring) as lathe
    const pts = []; const steps = 9, r0 = WALL_R + 0.6, h0 = 4.4;
    pts.push(new THREE.Vector2(r0 - 0.6, h0));
    for (let i = 0; i < steps; i++) { const r = r0 + i * 1.6, h = h0 + i * 1.05; pts.push(new THREE.Vector2(r, h)); pts.push(new THREE.Vector2(r, h + 1.05)); }
    pts.push(new THREE.Vector2(r0 + steps * 1.6, h0 + steps * 1.05));
    pts.push(new THREE.Vector2(r0 + steps * 1.6 + 0.5, 0));
    const standT = stoneTex([196, 168, 128]); standT.wrapS = standT.wrapT = THREE.RepeatWrapping; standT.repeat.set(40, 1);
    const stands = new THREE.Mesh(new THREE.LatheGeometry(pts.reverse(), 96), new THREE.MeshLambertMaterial({ map: standT, side: THREE.DoubleSide }));
    stands.receiveShadow = true; S.add(stands);
    this.standTopR = r0 + steps * 1.6; this.standTopH = h0 + steps * 1.05;

    // crowd (instanced)
    this.buildCrowd(r0, h0, steps);

    // upper arcade: pillars + arches (instanced)
    const N = 48, R = this.standTopR + 0.6, H = this.standTopH;
    const pillarG = mergeGeometries([new THREE.CylinderGeometry(0.5, 0.56, 7, 14).translate(0, 3.5, 0), new THREE.BoxGeometry(1.3, 0.35, 1.3).translate(0, 0.17, 0), new THREE.BoxGeometry(1.25, 0.3, 1.25).translate(0, 6.85, 0)]);
    const pil = new THREE.InstancedMesh(pillarG, mat(0xe2c79f), N); pil.castShadow = true;
    const archG = new THREE.TorusGeometry(R * Math.PI / N - 0.55, 0.42, 8, 18, Math.PI); archG.translate(0, 7, 0);
    const arch = new THREE.InstancedMesh(archG, mat(0xd6b88e), N);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2);
      m4.compose(v.set(Math.cos(a) * R, H, Math.sin(a) * R), q, one); pil.setMatrixAt(i, m4);
      const a2 = a + Math.PI / N; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a2 + Math.PI / 2 + Math.PI / 2);
      m4.compose(v.set(Math.cos(a2) * R, H, Math.sin(a2) * R), q, one); arch.setMatrixAt(i, m4);
    }
    S.add(pil); S.add(arch);
    const lint = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.7, R + 0.7, 1.4, 64, 1, true), new THREE.MeshLambertMaterial({ color: 0xc9a77a, side: THREE.DoubleSide }));
    lint.position.y = H + 8.2; S.add(lint);
    // velarium awnings (striped sails) on part of the ring
    const sailT = canvasTex(256, 64, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#e9dcc0' : '#a32a22'; x.fillRect(i * 32, 0, 32, h); } });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 1.25 + Math.PI * 0.95; const a1 = a - 0.2, a2 = a + 0.2;
      const g = new THREE.BufferGeometry();
      const Ro = R + 0.5, Ri = R - 9, hy = H + 8.9, hi = H + 6.2;
      const p = [Math.cos(a1) * Ro, hy, Math.sin(a1) * Ro, Math.cos(a2) * Ro, hy, Math.sin(a2) * Ro, Math.cos(a) * Ri, hi, Math.sin(a) * Ri];
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, .5, 1], 2)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: sailT, side: THREE.DoubleSide })); m.castShadow = true; S.add(m);
    }
    // emperor's box (north side, angle -PI/2 => z negative)
    const box = new THREE.Group(); const ea = -Math.PI / 2 + 0.78; box.position.set(Math.cos(ea) * (WALL_R + 2.2), 4.4, Math.sin(ea) * (WALL_R + 2.2)); box.rotation.y = -ea - Math.PI / 2; S.add(box);
    const plat = new THREE.Mesh(new THREE.BoxGeometry(7, 0.6, 3.5), mat(0xe8dcc6)); plat.position.y = 0.3; box.add(plat);
    for (const s of [-3.2, -1.1, 1.1, 3.2]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 3.4, 10), mat(0xf2ead8)); c.position.set(s, 2.3, 1.4); box.add(c); }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.35, 4), mat(0x5a1e5c)); roof.position.set(0, 4.1, 0.2); box.add(roof);
    const ped = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.2, 4), mat(0x5a1e5c)); ped.position.set(0, 4.85, 0.2); ped.rotation.y = Math.PI / 4; ped.scale.z = 0.55; box.add(ped);
    const trim2 = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.2, 4.2), mat(0xf2c14e, 0.7)); trim2.position.set(0, 3.9, 0.2); box.add(trim2);
    const drape = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.2), new THREE.MeshLambertMaterial({ map: bannerTex('#5a1e5c', '#f2c14e'), side: THREE.DoubleSide })); drape.position.set(0, -0.3, 1.78); box.add(drape);

    // props: broken columns (colliders) & barrels/crates
    const colM = mat(0xd4b48a);
    const props = [[9, -6, 'col'], [-8, 8, 'col'], [-11, -9, 'col'], [12, 9, 'col'], [3, 15, 'barrels'], [-16, 1, 'crate'], [17, -3, 'barrels'], [-3, -17, 'crate'], [20, 13, 'crate'], [-20, -12, 'barrels']];
    for (const [x, z, t] of props) {
      if (t === 'col') {
        const h = rr(1.4, 3.2); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, h, 10), colM); c.position.set(x, h / 2, z); c.castShadow = c.receiveShadow = true; S.add(c);
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 1.5), colM); b.position.set(x, 0.17, z); b.castShadow = true; S.add(b);
        const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.8, 10), colM); ch.position.set(x + 1.3, 0.4, z + 0.5); ch.rotation.z = Math.PI / 2; ch.rotation.y = rr(0, 3); ch.castShadow = true; S.add(ch);
        this.colliders.push({ x, z, r: 0.95 });
      } else if (t === 'barrels') {
        for (let i = 0; i < 3; i++) { const bx = x + (i - 1) * 0.75, bz = z + (i === 1 ? 0.6 : 0); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.95, 10), mat(0x7a4b22)); b.position.set(bx, 0.48, bz); b.castShadow = true; S.add(b); for (const y of [0.18, 0.78]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.025, 4, 12), mat(0x3b3631, 0.5)); r.rotation.x = Math.PI / 2; r.position.set(bx, y, bz); S.add(r); } }
        this.colliders.push({ x, z: z + 0.2, r: 1.3 });
      } else {
        const c = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 1.2), mat(0x8a5a2b)); c.position.set(x, 0.5, z); c.rotation.y = rr(0, 1); c.castShadow = c.receiveShadow = true; S.add(c);
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.8), mat(0x9a6a3b)); c2.position.set(x + 0.2, 1.35, z - 0.1); c2.rotation.y = rr(0, 1); c2.castShadow = true; S.add(c2);
        this.colliders.push({ x, z, r: 1.0 });
      }
    }
    // fire grates (hazards)
    const grateT = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#1a120c'; x.fillRect(0, 0, w, h); x.fillStyle = '#4a4038'; for (let i = 0; i < 9; i++) { x.fillRect(i * 16, 0, 5, h); x.fillRect(0, i * 16, w, 5); } x.strokeStyle = '#6a5a48'; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8); });
    for (const [x, z] of [[-6, -1], [7, 4]]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshLambertMaterial({ map: grateT })); g.rotation.x = -Math.PI / 2; g.position.set(x, 0.015, z); g.receiveShadow = true; S.add(g);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ color: 0xff5a10, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.set(x, 0.03, z); S.add(glow);
      this.hazards.push({ x, z, r: 1.35, t: rr(0, 6), period: 9, glow, active: false, warn: false });
    }
    // floating dust
    const N2 = 260, dp = new Float32Array(N2 * 3);
    for (let i = 0; i < N2; i++) { const a = rr(0, 6.3), d = rr(0, 26); dp[i * 3] = Math.cos(a) * d; dp[i * 3 + 1] = rr(0.2, 9); dp[i * 3 + 2] = Math.sin(a) * d; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffe2b0, size: 0.07, transparent: true, opacity: 0.55, depthWrite: false }));
    S.add(this.dust);
  }
  buildCrowd(r0, h0, steps) {
    const body = new THREE.CapsuleGeometry(0.2, 0.4, 3, 8); body.translate(0, 0.45, 0);
    const head = new THREE.SphereGeometry(0.15, 10, 8); head.translate(0, 0.98, 0);
    const armL = new THREE.CapsuleGeometry(0.05, 0.36, 2, 6); armL.translate(0.27, 0.95, 0);
    const armR = armL.clone(); armR.translate(-0.54, 0, 0);
    // color heads separately with vertex colors: body uses instance color, head skin via vertex color mult
    const setCol = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); const col = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
    setCol(body, 0xffffff); setCol(head, 0xf0c8a0); setCol(armL, 0xf0c8a0); setCol(armR, 0xf0c8a0);
    const ni = g => g.index ? g.toNonIndexed() : g;
    for (const g of [body, head, armL, armR]) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    const geo = mergeGeometries([ni(body), ni(head), ni(armL), ni(armR)]);
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    const seats = [];
    const rows = this.q >= 1 ? steps : 6;
    for (let i = 0; i < rows; i++) {
      const r = r0 + i * 1.6 + 0.8, h = h0 + i * 1.05 + 1.05; const n = Math.floor(r * 2 * Math.PI / (this.q >= 1 ? 1.15 : 1.6));
      for (let j = 0; j < n; j++) {
        if (Math.random() < 0.18) continue;
        const a = (j + rr(-0.25, 0.25)) / n * Math.PI * 2;
        if (Math.abs(angDiff(a, -Math.PI / 2 + 0.78)) < 0.16 && i < 4) continue; // emperor box
        seats.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: h, a, ph: rr(0, 6.3), sp: rr(5, 9), s: rr(0.9, 1.1) });
      }
    }
    const im = this.crowd = new THREE.InstancedMesh(geo, m, seats.length);
    const pal = [0xa32a22, 0x1f5fb3, 0xe9e3d2, 0x2f8f3a, 0xd07a12, 0x7b2fa8, 0x6b4a2b, 0x8a8a8a, 0xc9a24a, 0x0f8b8d];
    const col = new THREE.Color();
    seats.forEach((s, i) => { col.setHex(pal[(Math.random() * pal.length) | 0]); im.setColorAt(i, col); });
    this.seats = seats; this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
    this.updateCrowd(0, true);
    this.scene.add(im);
  }
  updateCrowd(t, force) {
    const im = this.crowd, ex = this.excite; const m4 = this._m4, q = this._q, v = this._v, sc = this._s;
    const half = force ? 0 : (this._flip = !this._flip) ? 0 : 1;
    for (let i = half; i < this.seats.length; i += force ? 1 : 2) {
      const s = this.seats[i];
      const bob = Math.max(0, Math.sin(t * s.sp + s.ph)) * (0.04 + ex * 0.35);
      q.setFromAxisAngle(this._up, -s.a - Math.PI / 2);
      sc.set(s.s, s.s * (1 + ex * 0.08 * Math.sin(t * s.sp + s.ph)), s.s);
      m4.compose(v.set(s.x, s.y + bob, s.z), q, sc); im.setMatrixAt(i, m4);
    }
    im.instanceMatrix.needsUpdate = true;
  }
  update(dt) {
    this.time += dt; const t = this.time;
    this.excite = Math.max(0, this.excite - dt * 0.25);
    this.updateCrowd(t);
    for (const f of this.torches) { const s = 0.85 + Math.sin(t * 17 + f.id) * 0.08 + Math.random() * 0.06; f.scale.set(0.55 * s, 0.9 * s, 1); }
    for (const g of this.gates) { g.open += (g.target - g.open) * Math.min(1, dt * 3); g.port.position.y = g.open * 3.6; }
    for (const h of this.hazards) {
      h.t += dt; const p = h.t % h.period;
      h.warn = p > h.period - 1.6 && p < h.period - 0.0; h.active = p < 1.4;
      h.glow.material.opacity = h.active ? 0.85 : h.warn ? 0.25 + Math.sin(t * 20) * 0.2 : 0.05;
    }
    const pa = this.dust.geometry.attributes.position.array;
    for (let i = 1; i < pa.length; i += 3) { pa[i] += dt * 0.12; if (pa[i] > 9) pa[i] = 0.2; }
    this.dust.geometry.attributes.position.needsUpdate = true;
  }
  // keep a point inside the arena + out of props
  collide(p, r) {
    const d = Math.hypot(p.x, p.z), max = ARENA_R - r;
    if (d > max) { p.x *= max / d; p.z *= max / d; }
    for (const c of this.colliders) {
      const dx = p.x - c.x, dz = p.z - c.z, dd = Math.hypot(dx, dz), m = c.r + r;
      if (dd < m && dd > 1e-4) { p.x = c.x + dx / dd * m; p.z = c.z + dz / dd * m; }
    }
  }
}
let _flame = null;
function flameTex() {
  if (_flame) return _flame;
  _flame = canvasTex(64, 128, (x, w, h) => { const g = x.createRadialGradient(32, 84, 2, 32, 74, 40); g.addColorStop(0, 'rgba(255,255,220,1)'); g.addColorStop(0.3, 'rgba(255,190,80,.9)'); g.addColorStop(0.7, 'rgba(255,90,20,.4)'); g.addColorStop(1, 'rgba(255,60,0,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(32, 74, 26, 52, 0, 0, 7); x.fill(); });
  return _flame;
}
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export { canvasTex, flameTex };
