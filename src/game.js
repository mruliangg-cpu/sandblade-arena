// Core gameplay: player, enemies, combat, modes, networking
import * as THREE from 'three';
import { WEAPONS, SHIELDS, ARMORS, ENEMIES, LADDER, NAMES, SKINS, TUNICS, CRESTS, OUTFITS, save, persist } from './data.js';
import { Humanoid, buildWeapon, mat } from './char.js';
import { Fighter3D, Assets, fxRoot } from './fighter.js';
const makeModel = look => Assets.ok ? new Fighter3D(look) : new Humanoid(look);
import { World, ARENA_R, angDiff } from './world.js';
import { Particles, Bolts, Snd } from './fx.js';
import { ViewModel, skinWeapon } from './view.js';
import { In, pollInput, isTouch } from './input.js';
import { Net } from './net.js';
import { gearStats, gearTiers, equipped, T, ARENAS } from './meta.js';
export const SKILLS = {
  rush: { n: 'Bull Rush', ic: '🐂', d: 'Charge forward, flattening everyone in your path.', cd: 9 },
  titan: { n: 'Titan Kick', ic: '🦶', d: 'A huge kick that launches a foe into the others.', cd: 7 },
  quake: { n: 'Quake Stomp', ic: '💥', d: 'A shockwave that knocks back everyone around you.', cd: 10 },
  whirl: { n: 'Whirlwind', ic: '🌀', d: 'Spin and slash everything nearby for 1.5s.', cd: 11 },
  chain: { n: 'Chain Lightning', ic: '⚡', d: 'Lightning jumps between up to 5 enemies.', cd: 9 },
  cry: { n: 'War Cry', ic: '📣', d: 'Stun nearby foes and gain +30% damage for 6s.', cd: 14 },
  mend: { n: 'Second Wind', ic: '💚', d: 'Heal 45% of your HP over 3 seconds.', cd: 18 },
};

const R = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const STATES = ['spawn', 'chase', 'circle', 'wind', 'strike', 'recover', 'block', 'hit', 'stun', 'dead', 'throw', 'slam', 'charge', 'cheer', 'kick', 'idle', 'roll', 'down'];
const EYE = 1.62;

export function playerLook(over = {}) {
  const o = OUTFITS.find(x => x.id === save.outfit) || OUTFITS[0];
  const ew = equipped('weapon'), es = equipped('shield'), tiers = gearTiers();
  return Object.assign({ tiers, weapon: ew ? ew.kind : 'fists', shield: es ? es.kind : 'none',
    skin: SKINS[save.skin % SKINS.length], tunic: o.tunic ?? TUNICS[save.tunic % TUNICS.length],
    crest: o.crest ?? CRESTS[save.crest % CRESTS.length], hair: o.hair ?? 0x2a1a10, armorTint: o.armorTint,
    armor: Math.max(tiers.body, tiers.head), wskin: save.wskin, beard: true,
  }, over);
}

function enemyLook(def, typeKey, lvl) {
  const tier = clamp(def.arm + Math.floor(lvl / 7), 0, 4);
  return {
    skin: pick(SKINS), tunic: def.boss ? 0x5a1e5c : pick([0x6b4a2b, 0x7a1c1c, 0x3b3b3b, 0x5b6b3a, 0x8a6a48, 0x4a3a6a]),
    crest: def.boss ? 0xf2c14e : pick(CRESTS), hair: pick([0x2b1b10, 0x3a2414, 0x5a3a20, 0x241a14, 0x7a5a38, 0x4a3426]),
    armor: tier, weapon: def.w, shield: def.s, scale: def.sc * R(0.96, 1.04), beard: Math.random() < 0.6,
    wskin: def.boss ? 'gilded' : 'steel', armorTint: def.boss ? 0xf0c64a : undefined,
  };
}

export class Game {
  constructor(renderer, ui) {
    this.r = renderer; this.ui = ui;
    this.quality = save.settings.quality;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(save.settings.fov, 1, 0.05, 900);
    this.cam.rotation.order = 'YXZ';
    this.world = new World(this.scene, this.quality);
    this.fx = new Particles(this.scene); this.scene.add(fxRoot);
    this.bolts = new Bolts(this.scene);
    this.vm = new ViewModel();
    this.enemies = new Map(); this.remotes = new Map(); this.drops = new Map(); this.projs = []; this.decals = [];
    this.nextId = 1; this.running = false; this.paused = false; this.mode = null;
    this.menuCam = { a: 0 }; this.shake = 0; this.slowmo = 0; this.hitstop = 0;
    this.texts = []; // floating damage numbers
    this.p = this.newPlayer();
    this.previewModel = null;
    this.setupNet();
    this.buildPreview();
  }
  // ---------------- player ----------------
  newPlayer() {
    return {
      pos: new THREE.Vector3(0, 0, 8), vel: new THREE.Vector3(), yaw: 0, pitch: 0, ground: true,
      hp: 100, maxHp: 100, st: 100, mana: 60, maxMana: 60, state: 'idle', t: 0, k: 0, combo: 0, comboT: 0,
      charge: 0, heavy: false, blocking: false, blockT: 9, dashT: 0, dashCD: 0, kickCD: 0, spellCD: 0, iframes: 0,
      hurt: 0, stunT: 0, dead: false, downed: false, reviveT: 0, attackHeld: false, stepT: 0, speed: 0,
      weapon: equipped('weapon')?.kind || 'fists', shield: equipped('shield')?.kind || 'none', armor: 0, runArmor: 0, potions: 0, skills: [], buffT: 0, healT: 0, whirlT: 0, rushT: 0, bonusDmg: 0, bonusHp: 0, coins: 0,
      kills: 0, dmgDealt: 0, lastHitBy: null,
    };
  }
  look() { const p = this.p; const o = { weapon: p.weapon, shield: WEAPONS[p.weapon].twoHand ? 'none' : p.shield }; if (p.runArmor) { o.tiers = Object.assign({}, gearTiers()); for (const k in o.tiers) o.tiers[k] = Math.max(o.tiers[k], p.runArmor); o.armor = p.runArmor; } return playerLook(o); }
  applyLoadout() {
    const p = this.p;
    const gs = this.gs = gearStats(); p.armorRed = Math.min(0.65, gs.armor + (p.runArmor ? ARMORS[p.runArmor].red * 0.6 : 0)); p.dmgMul = 1 + gs.dmgPct / 100; p.dmgAdd = gs.dmg; p.spdMul = 1 + gs.speedPct / 100;
    p.maxHp = 100 + gs.hp + (p.runArmor ? ARMORS[p.runArmor].hp : 0) + p.bonusHp; p.hp = Math.min(p.hp, p.maxHp); p.maxMana = Math.max(p.maxMana, 60 + T('arc') * 6);
    this.vm.build(this.look());
    if (this.online) Net.send('all', { k: 'look', id: Net.id, look: this.look(), name: save.name });
  }
  // ---------------- menu preview ----------------
  buildPreview() {
    if (this.previewModel) this.scene.remove(this.previewModel.root);
    this.previewModel = makeModel(playerLook());
    this.previewModel.root.position.set(0, 0, 0);
    this.scene.add(this.previewModel.root);
    this.previewModel.root.visible = !this.running;
  }
  // ---------------- match setup ----------------
  start(opts) {
    // opts: {mode:'duel'|'survival', online, ladder, diff}
    this.clearMatch();
    this.mode = opts.mode; this.opts = opts; this.online = !!opts.online; this.isHost = !this.online || Net.isHost;
    this.setArena(opts.arena || 'sunfall', !!opts.night);
    this.stageMode = !!opts.stage; this.weatherT = 6;
    for (const st of this.stains || []) this.scene.remove(st.m); this.stains = [];
    this.running = true; this.paused = false; this.previewModel.root.visible = false;
    const p = this.p = this.newPlayer();
    this.applyLoadout(); p.hp = p.maxHp;
    this.stats = { kills: 0, waves: 0, dmg: 0, coinsEarned: 0, won: false, start: performance.now() };
    if (this.mode === 'survival') {
      this.wave = 0; this.waveKilled = 0; this.waveTotal = 0; this.spawnQ = []; this.phase = 'intro'; this.phaseT = 0;
      p.coins = 0; p.potions = 1;
      const spot = this.spawnSpot(Net.players.findIndex(x => x.id === Net.id));
      p.pos.copy(spot); p.yaw = Math.atan2(p.pos.x, p.pos.z);
      this.nextWave();
    } else {
      this.round = 1; this.wins = [0, 0]; this.phase = 'intro'; this.phaseT = 0;
      this.resetDuelPositions();
      if (!this.online) this.spawnDuelOpponent();
      this.ui.banner('ROUND 1', 'FIGHT!');
      Snd.play('horn');
    }
    this.world.excite = 0.6;
    this.buildProps(); this.vm.setHeld(null);
  }
  setArena(id, night) {
    if (this.world && this.world.theme.id === id && this.world.night === night) return;
    if (this.world) this.world.dispose();
    this.world = new World(this.scene, this.quality, { id, night }); this.night = night; this.arenaId = id;
  }
  spawnSpot(i) { const a = (i < 0 ? 0 : i) * 1.4 - 0.7; return new THREE.Vector3(Math.sin(a) * 3, 0, Math.cos(a) * 3 + 2); }
  resetDuelPositions() {
    const p = this.p; const side = this.online ? (Net.isHost ? 0 : 1) : 0;
    p.pos.set(0, 0, side === 0 ? 8 : -8); p.yaw = side === 0 ? 0 : Math.PI; p.pitch = 0; p.vel.set(0, 0, 0);
    p.hp = p.maxHp; p.st = 100; p.mana = p.maxMana; p.dead = false; p.state = 'idle'; p.stunT = 0;
  }
  spawnDuelOpponent() {
    const o = this.opts; let def, lvl, name;
    if (o.ladder != null) { const L = LADDER[o.ladder]; def = L.t; lvl = L.lvl + save.prestige * 6; name = L.n; }
    else { lvl = [2, 6, 11, 16][o.diff || 1]; def = pick(['sword', 'axe', 'spear', 'clubman', 'brute']); name = pick(NAMES) + ' the ' + pick(['Bold', 'Grim', 'Swift', 'Cruel', 'Red', 'Unbroken']); }
    const e = this.spawnEnemy(def, lvl, new THREE.Vector3(0, 0, -8), { duel: true, name });
    e.state = 'chase'; e.yaw = 0;
  }
  clearMatch() {
    for (const e of this.enemies.values()) { this.scene.remove(e.model.root); e.model.trail?.dispose(); }
    for (const r of this.remotes.values()) this.scene.remove(r.model.root);
    for (const d of this.drops.values()) this.scene.remove(d.obj);
    for (const pr of this.projs) this.scene.remove(pr.obj);
    this.enemies.clear(); this.drops.clear(); this.projs = []; this.texts = [];
    for (const r of this.remotes.values()) { r.model = this.makeRemoteModel(r); }
    for (const g of this.world.gates) g.target = 0;
  }
  quit() {
    this.running = false; this.clearMatch(); for (const pr of this.props || []) this.scene.remove(pr.obj); this.props = []; this.held = null;
    for (const r of this.remotes.values()) this.scene.remove(r.model.root);
    this.remotes.clear();
    if (this.online) { Net.leave(); this.online = false; }
    this.buildPreview();
    In.enabled = false; document.exitPointerLock?.();
  }
  // ---------------- enemies ----------------
  spawnEnemy(type, lvl, pos, extra = {}) {
    const def = ENEMIES[type]; const id = extra.id || ('e' + this.nextId++);
    const look = extra.look || enemyLook(def, type, lvl);
    const model = makeModel(look); model.root.position.copy(pos); this.scene.add(model.root);
    const elite = this.night ? 1 : 0; const hpMul = (1 + 0.13 * (lvl - 1)) * (elite ? 1.35 : 1), dMul = (1 + 0.075 * (lvl - 1)) * (elite ? 1.25 : 1);
    const e = {
      id, type, def, lvl, model, look, pos: pos.clone(), vel: new THREE.Vector3(), yaw: Math.atan2(-pos.x, -pos.z),
      hp: Math.round(def.hp * hpMul), maxHp: Math.round(def.hp * hpMul), dmg: def.dmg * dMul, state: extra.state || 'spawn', t: 0, k: 0,
      atkCD: R(0.5, 1.5), stunT: 0, hitT: 0, blocking: false, name: extra.name || (def.n + ' ' + pick(NAMES)), duel: !!extra.duel,
      speed: def.spd * (1 + Math.min(0.25, lvl * 0.012)), radius: 0.42 * def.sc, armorRed: ARMORS[look.armor].red, strafe: Math.random() < 0.5 ? 1 : -1,
      skill: clamp(0.15 + lvl * 0.05, 0.15, 0.9), combo: 0, deadT: 0, tpos: pos.clone(), tyaw: 0, lastHitBy: null,
      reach: WEAPONS[def.w].reach * def.sc + 0.25, spawnT: 0,
    };
    e.model.root.rotation.y = e.yaw;
    this.enemies.set(id, e);
    if (this.online && this.isHost && !extra.remote) Net.send('all', { k: 'espawn', id, type, lvl, name: e.name, look, x: pos.x, z: pos.z, st: e.state, duel: e.duel });
    return e;
  }
  // list of player targets for AI: local + remote alive
  targets() {
    const out = [];
    const p = this.p;
    if (!p.dead && !p.downed) out.push({ id: Net.id || 'me', pos: p.pos, blocking: p.blocking, yaw: p.yaw, local: true, att: 0 });
    if (this.mode === 'survival') for (const r of this.remotes.values()) if (!r.dead && !r.downed && r.hp > 0) out.push({ id: r.id, pos: r.pos, blocking: r.blocking, yaw: r.yaw, local: false, att: 0 });
    return out;
  }
  updateEnemies(dt) {
    const T = this.targets();
    // tokens: count attackers per target
    for (const e of this.enemies.values()) if (e.target && (e.state === 'wind' || e.state === 'strike' || e.state === 'throw' || e.state === 'slam')) { const t = T.find(x => x.id === e.target); if (t) t.att++; }
    const maxTok = this.mode === 'survival' ? 2 + Math.min(2, Math.floor((this.wave || 1) / 6)) : 9;
    for (const e of this.enemies.values()) {
      e.t += dt;
      if (e.rag) { this.updateRag(e, dt); if (e.state === 'dead') { this.updateDeadEnemy(e, dt); } continue; }
      if (e.state === 'dead') { this.updateDeadEnemy(e, dt); continue; }
      if (!this.isHost) continue;
      // knockback velocity
      if (e.vel.lengthSq() > 0.01) {
        e.pos.addScaledVector(e.vel, dt); e.vel.multiplyScalar(Math.pow(0.02, dt));
        const d = Math.hypot(e.pos.x, e.pos.z);
        if (e._titan > 0) { e._titan -= dt; for (const o of this.enemies.values()) if (o !== e && o.state !== 'dead' && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 1.1 && !o._tk) { o._tk = 1; this.damageEnemy(o, 16, e.lastHitBy, { dx: e.vel.x / 10, dz: e.vel.z / 10, kb: 8, stun: 1 }); } if (e._titan <= 0) for (const o of this.enemies.values()) o._tk = 0; }
        if (d > ARENA_R - e.radius - 0.05 && e.vel.length() > 5) { this.damageEnemy(e, 12, null, { wall: true }); e.vel.multiplyScalar(-0.3); this.shake = Math.max(this.shake, 0.2); }
      }
      this.world.collide(e.pos, e.radius);
      // pick target
      let tgt = null, bd = 1e9;
      for (const t of T) { const d = Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z); if (d < bd) { bd = d; tgt = t; } }
      e.target = tgt ? tgt.id : null;
      if (e.stunT > 0) { e.stunT -= dt; if (e.state !== 'stun') this.setE(e, 'stun'); if (e.stunT <= 0) this.setE(e, 'chase'); continue; }
      if (e.state === 'hit') { if (e.t > 0.32) this.setE(e, 'chase'); continue; }
      if (!tgt) { if (e.state !== 'cheer') this.setE(e, 'cheer'); continue; }
      const dx = tgt.pos.x - e.pos.x, dz = tgt.pos.z - e.pos.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz);
      const turn = (rate) => { e.yaw += angDiff(e.yaw, want) * Math.min(1, dt * rate); };
      const move = (vx, vz, sp) => { const l = Math.hypot(vx, vz) || 1; e.pos.x += vx / l * sp * dt; e.pos.z += vz / l * sp * dt; e.moving = sp; };
      e.moving = 0;
      const ranged = e.def.ranged;
      switch (e.state) {
        case 'spawn': {
          const toC = Math.hypot(e.pos.x, e.pos.z); move(-e.pos.x, -e.pos.z, e.speed * 0.8); turn(6);
          if (toC < ARENA_R - 3.2 || e.t > 3) this.setE(e, 'chase');
          break;
        }
        case 'cheer': if (tgt) this.setE(e, 'chase'); break;
        case 'chase': case 'circle': {
          turn(8); e.atkCD -= dt;
          const range = ranged ? 9 : e.reach * 0.85;
          const canTok = tgt.att < maxTok || e.duel;
          // block reaction (duel & shield users)
          if (!ranged && d < 3.6 && tgt.local && this.p.state === 'wind' && !e.def.heavy && Math.random() < (e.duel ? 0.5 : 0.12) * e.skill * dt * 8) { e.rollDir = Math.random() < 0.5 ? 1 : -1; this.setE(e, 'roll'); break; }
          if (!ranged && d < 4 && tgt.local && this.p.state === 'wind' && (e.def.blocks || e.duel) && Math.random() < (e.def.blocks || 0.2) * (0.4 + e.skill) * dt * 8) { this.setE(e, 'block'); break; }
          if (ranged) {
            if (d < 5) move(-dx, -dz, e.speed * 0.9);
            else if (d > 12) move(dx, dz, e.speed);
            else { move(-dz * e.strafe, dx * e.strafe, e.speed * 0.5); if (Math.random() < dt * 0.3) e.strafe *= -1; }
            if (e.atkCD <= 0 && d < 16 && canTok) { this.setE(e, 'throw'); tgt.att++; }
          } else if (d > range + 0.2) {
            // approach; if too many attackers, orbit at distance
            if (!canTok && d < 5) { move(-dz * e.strafe + dx * (d < 3.2 ? -1 : 0.2), dx * e.strafe + dz * (d < 3.2 ? -1 : 0.2), e.speed * 0.55); e.state = 'circle'; }
            else move(dx, dz, e.speed * (d > 7 ? 1 : 0.85));
            if (e.def.boss && d > 6 && d < 13 && e.atkCD <= 0 && Math.random() < dt * 0.8) { this.setE(e, 'charge'); }
          } else {
            if (e.atkCD <= 0 && canTok) {
              tgt.att++;
              if ((e.def.heavy || e.def.boss) && Math.random() < 0.3) this.setE(e, 'slam');
              else this.setE(e, 'wind');
            } else {
              move(-dz * e.strafe, dx * e.strafe, e.speed * 0.45);
              if (d < e.reach * 0.5) move(-dx, -dz, e.speed * 0.6);
              if (Math.random() < dt * 0.4) e.strafe *= -1;
              if (e.duel && Math.random() < dt * e.skill * 0.6 && tgt.local && this.p.state === 'wind') this.setE(e, 'block');
            }
          }
          break;
        }
        case 'roll': {
          e.k = e.t / 0.75; const rx = -dz * e.rollDir - dx * 0.6, rz = dx * e.rollDir - dz * 0.6; const rl = Math.hypot(rx, rz) || 1;
          if (e.t < 0.6) { e.pos.x += rx / rl * 6.5 * dt; e.pos.z += rz / rl * 6.5 * dt; }
          turn(4); if (e.t > 0.75) { e.atkCD = Math.min(e.atkCD, 0.2); this.setE(e, 'chase'); }
          break;
        }
        case 'block': {
          turn(10); e.blocking = true;
          if (e.t > R(0.6, 1.1)) { e.blocking = false; this.setE(e, Math.random() < 0.5 + e.skill * 0.4 ? 'wind' : 'chase'); }
          break;
        }
        case 'wind': {
          turn(e.duel ? 9 : 5);
          const wt = Math.max(0.3, e.def.wind * (1.15 - e.skill * 0.35));
          e.k = e.t / wt;
          if (d > e.reach * 0.7) move(dx, dz, e.speed * 0.35);
          if (e.t >= wt) { this.setE(e, 'strike'); Snd.play(e.def.heavy ? 'swingH' : 'swing', this.vol(e.pos) * 0.8); this.enemyStrike(e, tgt, e.dmg, e.reach, 0.95); }
          break;
        }
        case 'strike': { e.k = e.t / 0.14; if (e.t > 0.14) this.setE(e, 'recover'); break; }
        case 'recover': {
          const rt = 0.45 - e.skill * 0.15; e.k = e.t / rt;
          if (e.t > rt) {
            e.combo++;
            if (e.combo < (e.def.boss ? 3 : e.duel ? 1 + Math.floor(e.skill * 2.5) : 1) && d < e.reach + 0.6 && Math.random() < 0.6 + e.skill * 0.3) this.setE(e, 'wind');
            else { e.combo = 0; e.atkCD = (e.duel ? R(0.35, 1.0) : R(0.8, 2.0)) * (1.25 - e.skill * 0.5); this.setE(e, 'chase'); }
          }
          break;
        }
        case 'throw': {
          turn(8); e.k = e.t / 0.9;
          if (e.t >= 0.65 && !e.thrown) { e.thrown = true; this.throwJavelin(e, tgt); }
          if (e.t > 0.9) { e.thrown = false; e.atkCD = R(1.8, 3.2); this.setE(e, 'chase'); }
          break;
        }
        case 'slam': {
          const st = 1.0; e.k = e.t / (st + 0.5); turn(3);
          if (e.t > 0.2 && !e.slamWarn) { e.slamWarn = true; this.addWarn(e.pos.x + Math.sin(e.yaw) * 1.6, e.pos.z + Math.cos(e.yaw) * 1.6, 3.2, st - 0.2); }
          if (e.t >= st && !e.slammed) {
            e.slammed = true; const cx = e.pos.x + Math.sin(e.yaw) * 1.6, cz = e.pos.z + Math.cos(e.yaw) * 1.6;
            Snd.play('hitH', this.vol(e.pos)); this.fx.burst('dust', cx, 0, cz, 0, 0, 4); this.shake = Math.max(this.shake, 0.5 * this.vol(e.pos));
            for (const t of T) { const dd = Math.hypot(t.pos.x - cx, t.pos.z - cz); if (dd < 3.2) this.hitTarget(t, e.dmg * 1.3, e, { kb: 9, unblockable: false, heavy: true }); }
          }
          if (e.t > st + 0.5) { e.slamWarn = e.slammed = false; e.atkCD = R(1, 2); this.setE(e, 'chase'); }
          break;
        }
        case 'charge': {
          if (e.t < 0.5) { turn(10); e.k = 0; }
          else { e.k = 1; move(Math.sin(e.yaw), Math.cos(e.yaw), 13); if (d < 1.6 && !e.charged) { e.charged = true; this.hitTarget(tgt, e.dmg * 0.9, e, { kb: 11, heavy: true }); } }
          if (e.t > 1.25) { e.charged = false; e.atkCD = R(0.5, 1); this.setE(e, 'chase'); }
          break;
        }
      }
      if (e.state !== 'block') e.blocking = false;
      // hazards
      this.hazardCheck(e.pos, (dmg) => this.damageEnemy(e, dmg * 1.5, null, { fire: true }), e);
    }
    // separation
    const arr = [...this.enemies.values()].filter(e => e.state !== 'dead');
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
      const a = arr[i], b = arr[j]; const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), m = a.radius + b.radius + 0.15;
      if (d < m && d > 1e-3) { const push = (m - d) / 2; a.pos.x -= dx / d * push; a.pos.z -= dz / d * push; b.pos.x += dx / d * push; b.pos.z += dz / d * push; }
    }
  }
  setE(e, s) { e.state = s; e.t = 0; e.k = 0; }
  // ragdoll-style launch: the body flies, tumbles, bounces, then lies down (and gets back up if alive)
  launch(e, dx, dz, kb, dead) {
    const l = Math.hypot(dx, dz) || 1;
    e.rag = { vx: dx / l * kb * 0.85, vz: dz / l * kb * 0.85, vy: 2.5 + kb * 0.32, y: 0.05, spin: (Math.random() < 0.5 ? 1 : -1) * (4 + kb * 0.4), tilt: 0, phase: 'fly', t: 0, dead: !!dead, ax: dz / l, az: -dx / l, bounces: 0 };
    e.vel.set(0, 0, 0); e.blocking = false;
    if (!dead && e.state !== 'dead') this.setE(e, 'down');
    if (this.online && this.isHost) Net.send('all', { k: 'rag', id: e.id, vx: e.rag.vx, vz: e.rag.vz, vy: e.rag.vy, sp: e.rag.spin });
  }
  updateRag(e, dt) {
    const r = e.rag; r.t += dt;
    if (r.phase === 'fly') {
      r.vy -= 16 * dt; r.y += r.vy * dt; e.pos.x += r.vx * dt; e.pos.z += r.vz * dt; r.tilt += r.spin * dt;
      const before = { x: e.pos.x, z: e.pos.z }; this.world.collide(e.pos, 0.35);
      if (Math.abs(before.x - e.pos.x) + Math.abs(before.z - e.pos.z) > 0.01) { r.vx *= -0.35; r.vz *= -0.35; if (this.isHost && Math.hypot(r.vx, r.vz) > 1) this.damageEnemy(e, 8, e.lastHitBy, { wall: true }); this.shake = Math.max(this.shake, 0.15 * this.vol(e.pos)); }
      // bodies flying into other fighters knock them over too
      if (this.isHost && Math.hypot(r.vx, r.vz) > 5) for (const o of this.enemies.values()) if (o !== e && o.state !== 'dead' && !o.rag && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 0.9) { this.damageEnemy(o, 10, e.lastHitBy, { dx: r.vx / 8, dz: r.vz / 8, kb: 9 }); }
      if (r.y <= 0) {
        r.y = 0; this.fx.burst('dust', e.pos.x, 0, e.pos.z, 0, 0, 0.8); Snd.play('kick', this.vol(e.pos) * 0.8);
        if (r.bounces < 1 && Math.abs(r.vy) > 4) { r.vy = -r.vy * 0.32; r.vx *= 0.55; r.vz *= 0.55; r.bounces++; r.spin *= 0.4; }
        else { r.phase = 'slide'; r.t = 0; }
      }
    } else if (r.phase === 'slide') {
      e.pos.x += r.vx * dt; e.pos.z += r.vz * dt; r.vx *= Math.pow(0.02, dt); r.vz *= Math.pow(0.02, dt); r.tilt *= Math.pow(0.001, dt); this.world.collide(e.pos, 0.35);
      if (r.t > 0.35) { r.phase = 'lie'; r.t = 0; r.tilt = 0; }
    } else if (r.phase === 'lie') {
      if (!r.dead && e.state !== 'dead' && r.t > (e.duel ? 0.6 : 1.1)) { r.phase = 'getup'; r.t = 0; }
    } else if (r.phase === 'getup') {
      if (r.t > 0.9) { e.rag = null; if (e.state === 'down') this.setE(e, 'chase'); }
    }
  }
  blood(x, z, size = 1) {
    if (!this._bloodTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(${110 + Math.random() * 40},8,6,${0.5 + Math.random() * 0.4})`; g.beginPath(); g.ellipse(64 + R(-30, 30), 64 + R(-30, 30), R(6, 26), R(5, 18), R(0, 3), 0, 7); g.fill(); } this._bloodTex = new THREE.CanvasTexture(c); this._bloodGeo = new THREE.PlaneGeometry(1, 1); }
    const m = new THREE.Mesh(this._bloodGeo, new THREE.MeshBasicMaterial({ map: this._bloodTex, transparent: true, depthWrite: false, opacity: 0.85 }));
    m.rotation.set(-Math.PI / 2, 0, R(0, 6.28)); m.position.set(x, 0.02 + Math.random() * 0.01, z); m.scale.setScalar(size * R(0.8, 1.3)); this.scene.add(m);
    this.stains = this.stains || []; this.stains.push({ m, t: 0 }); if (this.stains.length > 70) { const o = this.stains.shift(); this.scene.remove(o.m); o.m.material.dispose(); }
  }
  enemyStrike(e, tgt, dmg, reach, cone) {
    if (!tgt) return;
    const dx = tgt.pos.x - e.pos.x, dz = tgt.pos.z - e.pos.z, d = Math.hypot(dx, dz);
    const ang = Math.abs(angDiff(e.yaw, Math.atan2(dx, dz)));
    if (d <= reach + 0.45 && ang < cone) this.hitTarget(tgt, dmg, e, { kb: WEAPONS[e.def.w].kb });
  }
  hitTarget(t, dmg, e, opts) {
    if (t.local) this.damagePlayer(dmg, e.pos, Object.assign({ eid: e.id }, opts));
    else Net.send(t.id, { k: 'edmg', dmg, x: e.pos.x, z: e.pos.z, eid: e.id, kb: opts.kb || 3, heavy: !!opts.heavy, proj: !!opts.proj });
  }
  throwJavelin(e, tgt) {
    const from = new THREE.Vector3(e.pos.x, 1.7 * e.def.sc, e.pos.z);
    const to = tgt.pos.clone(); to.y = 1.2;
    const d = Math.hypot(to.x - from.x, to.z - from.z); const tt = d / 17;
    const v = new THREE.Vector3((to.x - from.x) / tt, (to.y - from.y) / tt + 9.8 * tt / 2, (to.z - from.z) / tt);
    this.spawnProj(from, v, e.dmg, e.id);
    if (this.online) Net.send('all', { k: 'proj', x: from.x, y: from.y, z: from.z, vx: v.x, vy: v.y, vz: v.z });
    Snd.play('throw', this.vol(e.pos));
  }
  spawnProj(from, v, dmg, owner) {
    const obj = buildWeapon('spear'); obj.scale.setScalar(0.8); this.scene.add(obj); obj.position.copy(from);
    this.projs.push({ pos: from.clone(), vel: v, dmg, owner, obj, life: 4, stuck: false });
  }
  updateProjs(dt) {
    for (const pr of this.projs) {
      pr.life -= dt;
      if (!pr.stuck) {
        pr.vel.y -= 9.8 * dt; pr.pos.addScaledVector(pr.vel, dt);
        pr.obj.position.copy(pr.pos); pr.obj.lookAt(pr.pos.clone().add(pr.vel)); pr.obj.position.addScaledVector(pr.vel.clone().normalize(), -1.4);
        if (pr.pos.y < 0.05 || Math.hypot(pr.pos.x, pr.pos.z) > ARENA_R + 1) { pr.stuck = true; this.fx.burst('dust', pr.pos.x, 0, pr.pos.z, 0, 0, 0.4); pr.life = Math.min(pr.life, 2); }
        if (this.isHost && pr.dmg) {
          for (const t of this.targets()) {
            if (Math.hypot(t.pos.x - pr.pos.x, t.pos.z - pr.pos.z) < 0.6 && pr.pos.y > 0.2 && pr.pos.y < 2.0) {
              const e = this.enemies.get(pr.owner) || { id: pr.owner, pos: pr.pos.clone().sub(pr.vel) };
              this.hitTarget(t, pr.dmg, e, { kb: 3, proj: true }); pr.dmg = 0; pr.life = 0;
            }
          }
        }
      }
      if (pr.life <= 0) this.scene.remove(pr.obj);
    }
    this.projs = this.projs.filter(p => p.life > 0);
  }
  updateDeadEnemy(e, dt) {
    e.deadT += dt;
    if (e.vel.lengthSq() > 0.01) { e.pos.addScaledVector(e.vel, dt); e.vel.multiplyScalar(Math.pow(0.05, dt)); this.world.collide(e.pos, 0.3); }
    if (e.deadT > 7) e.pos.y -= dt * 0.35;
    if (e.deadT > 10) { this.scene.remove(e.model.root); e.model.trail?.dispose(); this.enemies.delete(e.id); }
  }
  // damage an enemy (host authoritative; guests send requests)
  damageEnemy(e, dmg, by, o = {}) {
    if (e.state === 'dead') return 0;
    if (!this.isHost) { Net.send('host', { k: 'hit', eid: e.id, dmg, dx: o.dx || 0, dz: o.dz || 0, kb: o.kb || 0, stun: o.stun || 0, heavy: !!o.heavy, fire: !!o.fire, wall: !!o.wall }); return dmg; }
    dmg = Math.max(1, Math.round(dmg));
    e.hp -= dmg; e.flash = 1; e.lastHitBy = by || e.lastHitBy;
    if (o.kb) { if (o.kb >= 8 && !e.def.boss && (!e.def.heavy || o.kb >= 14)) { this.launch(e, o.dx || 0, o.dz || 0, o.kb); } else { e.vel.x += (o.dx || 0) * o.kb; e.vel.z += (o.dz || 0) * o.kb; } }
    if (save.settings.blood && dmg >= 8) this.blood(e.pos.x + R(-.4, .4), e.pos.z + R(-.4, .4), 0.4 + dmg / 60);
    if (e.rag) { /* already airborne */ }
    else if (o.stun) { e.stunT = Math.max(e.stunT, o.stun); this.setE(e, 'stun'); }
    else if (!e.def.boss && (o.heavy || Math.random() < 0.55) && e.state !== 'slam' && e.state !== 'charge' && e.hp > 0) this.setE(e, 'hit');
    if (e.hp <= 0) this.killEnemy(e, o.dx || 0, o.dz || 0, by);
    return dmg;
  }
  killEnemy(e, dx, dz, by) {
    const wasRag = !!e.rag;
    e.hp = 0; this.setE(e, 'dead'); e.deadT = 0; e.blocking = false;
    if (!wasRag && (Math.abs(dx) + Math.abs(dz)) > 0 && Math.random() < 0.55) this.launch(e, dx, dz, 7 + Math.random() * 4, true);
    if (save.settings.blood) this.blood(e.pos.x, e.pos.z, 1.1);
    e.model.fallDir = Math.random() < 0.7 ? 1 : -1; e.model.fallSide = R(-1, 1);
    // fall away from hit
    if (dx || dz) { const local = angDiff(e.yaw, Math.atan2(dx, dz)); e.model.fallDir = Math.abs(local) < Math.PI / 2 ? -1 : 1; e.vel.x += dx * 3; e.vel.z += dz * 3; }
    Snd.play('die', this.vol(e.pos)); this.world.excite = Math.min(1, this.world.excite + 0.35);
    if (this.world.excite > 0.6) Snd.play('cheer', 0.5);
    if (this.online) Net.send('all', { k: 'edie', id: e.id, dx, dz, fd: e.model.fallDir, fs: e.model.fallSide, by });
    this.onEnemyDeath(e, by);
  }
  onEnemyDeath(e, by) {
    const me = by === (Net.id || 'me') || (!this.online && by);
    if (me) { this.p.kills++; this.stats.kills++; const c = Math.round(e.def.gold * (1 + e.lvl * 0.06) * (this.night ? 1.4 : 1) * (1 + T('grd') * 0.05)); this.p.coins += c; this.stats.coinsEarned += c; this.ui.kill(e.name, c); }
    if (this.mode === 'survival') {
      this.waveKilled++;
      if (this.isHost) {
        // drops
        if (Math.random() < 0.28) this.spawnDrop('hp', e.pos.x, e.pos.z);
        else if (Math.random() < 0.22) this.spawnDrop('mana', e.pos.x, e.pos.z);
        if (e.def.w !== 'fists' && e.def.w !== 'club' && Math.random() < (e.def.boss ? 1 : 0.16)) this.spawnDrop('w:' + e.def.w, e.pos.x + R(-.5, .5), e.pos.z + R(-.5, .5));
      }
    } else if (this.mode === 'duel' && !this.online) this.duelRoundEnd(0);
  }
  // ---------------- drops ----------------
  spawnDrop(kind, x, z, id) {
    id = id || ('d' + this.nextId++);
    let obj;
    if (kind.startsWith('w:')) {
      obj = new THREE.Group(); const w = buildWeapon(kind.slice(2)); w.rotation.x = -Math.PI / 2; w.position.y = 0.2; obj.add(w);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.65, 24), new THREE.MeshBasicMaterial({ color: 0xffd56a, transparent: true, opacity: 0.6, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; obj.add(ring);
    } else {
      const c = kind === 'hp' ? 0x3ddc6a : 0x4aa8ff;
      obj = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), new THREE.MeshBasicMaterial({ color: c }));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: c, map: this.glowTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); glow.scale.setScalar(1.0); obj.add(glow);
    }
    obj.position.set(x, 0.5, z); this.scene.add(obj);
    this.drops.set(id, { id, kind, obj, x, z, t: 0 });
    if (this.online && this.isHost) Net.send('all', { k: 'drop', id, kind, x, z });
  }
  glowTex() {
    if (this._glow) return this._glow;
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 1, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return this._glow = new THREE.CanvasTexture(c);
  }
  updateDrops(dt) {
    const p = this.p;
    this.nearWeapon = null;
    for (const d of this.drops.values()) {
      d.t += dt; d.obj.rotation.y += dt * 2; d.obj.position.y = (d.kind.startsWith('w:') ? 0 : 0.45) + Math.sin(d.t * 3) * 0.08;
      const dist = Math.hypot(p.pos.x - d.x, p.pos.z - d.z);
      if (d.kind.startsWith('w:')) { if (dist < 1.6 && !p.dead) this.nearWeapon = d; }
      else if (!p.dead && !p.downed && dist < 3.2) {
        // magnet locally (visual) then collect
        d.x += (p.pos.x - d.x) * Math.min(1, dt * 6); d.z += (p.pos.z - d.z) * Math.min(1, dt * 6); d.obj.position.x = d.x; d.obj.position.z = d.z;
        if (dist < 0.8 && !d.claimed) { d.claimed = true; if (this.online && !this.isHost) Net.send('host', { k: 'pickreq', id: d.id }); else this.grantDrop(d.id, Net.id || 'me'); }
      }
      if (d.t > 40 && !d.kind.startsWith('w:')) this.removeDrop(d.id);
    }
  }
  grantDrop(id, who) {
    const d = this.drops.get(id); if (!d) return;
    this.removeDrop(id);
    if (this.online && this.isHost) Net.send('all', { k: 'picked', id, by: who, kind: d.kind });
    if (who === (Net.id || 'me')) this.applyDrop(d.kind);
  }
  applyDrop(kind) {
    const p = this.p;
    if (kind === 'hp') { p.hp = Math.min(p.maxHp, p.hp + 25); Snd.play('heal'); this.fx.burst('heal', p.pos.x, 0, p.pos.z); }
    else if (kind === 'mana') { p.mana = Math.min(p.maxMana, p.mana + 25); Snd.play('heal', 0.6); }
    else if (kind.startsWith('w:')) { p.weapon = kind.slice(2); this.applyLoadout(); Snd.play('buy'); this.ui.toast('Picked up ' + WEAPONS[p.weapon].n); }
  }
  removeDrop(id) { const d = this.drops.get(id); if (d) { this.scene.remove(d.obj); this.drops.delete(id); } }
  // ---------------- hazards & warnings ----------------
  hazardCheck(pos, fn, who) {
    who.slowT = Math.max(0, (who.slowT || 0) - 1 / 60); who.icy = false;
    for (const h of this.world.hazards) {
      const inside = h.shape === 'box' ? Math.abs(pos.x - h.x) < h.r && Math.abs(pos.z - h.z) < h.r : Math.hypot(pos.x - h.x, pos.z - h.z) < h.r;
      if (!inside) continue;
      if (h.type === 'ice') { who.icy = true; continue; }
      if (h.type === 'bog') { who.slowT = 0.3; }
      if (h.type === 'fire' && !h.active) continue;
      if (h.type === 'fire' || h.type === 'lava' || h.type === 'bog') {
        who._burn = (who._burn || 0) - (1 / 60);
        if (who._burn <= 0) { who._burn = 0.45; fn(h.type === 'lava' ? 14 : h.type === 'bog' ? 4 : 9); if (h.type === 'lava') this.fx.burst('fire', pos.x, 0, pos.z, 0, 0, 0.15); }
      }
    }
  }
  // arena weather: wind gusts (Salt Flats) and lightning strikes (Storm Citadel)
  updateWeather(dt) {
    if (!this.isHost || this.phase !== 'fight') return;
    const id = this.arenaId; if (id !== 'salt' && id !== 'storm') return;
    this.weatherT -= dt;
    if (id === 'salt') {
      if (this.gust) { this.gust.t -= dt; const g = this.gust; for (const e of this.enemies.values()) if (e.state !== 'dead') { e.pos.x += g.x * 3.2 * dt; e.pos.z += g.z * 3.2 * dt; } if (!this.online || true) { this.p.vel.x += g.x * 9 * dt; this.p.vel.z += g.z * 9 * dt; } if (g.t <= 0) this.gust = null; if (Math.random() < 0.5) this.fx.burst('dust', this.p.pos.x + R(-6, 6), 0.3, this.p.pos.z + R(-6, 6), 0, 0, 0.4); }
      if (this.weatherT <= 0) { this.weatherT = R(9, 14); const a = R(0, 6.28); this.gust = { x: Math.cos(a), z: Math.sin(a), t: 2.2 }; this.ui.toast('🌬️ Wind gust!'); Snd.play('throw', 0.8); if (this.online) Net.send('all', { k: 'gust', x: this.gust.x, z: this.gust.z }); }
    }
    if (id === 'storm' && this.weatherT <= 0) {
      this.weatherT = R(2.5, 4.5);
      const T2 = this.targets(); const t = T2.length ? pick(T2) : null; if (!t) return;
      const x = t.pos.x + R(-3, 3), z = t.pos.z + R(-3, 3); this.addWarn(x, z, 2.4, 1.3);
      if (this.online) Net.send('all', { k: 'strike', x, z });
      setTimeout(() => this.lightning(x, z, true), 1300);
    }
  }
  lightning(x, z, auth) {
    if (!this.running) return;
    this.bolts.add(new THREE.Vector3(x + R(-1, 1), 30, z + R(-1, 1)), new THREE.Vector3(x, 0.1, z), 0.35); this.bolts.add(new THREE.Vector3(x, 30, z), new THREE.Vector3(x, 0.1, z), 0.3);
    this.fx.burst('zap', x, 0.4, z, 0, 0, 1.5); Snd.play('zap', this.vol({ x, z })); this.shake = Math.max(this.shake, 0.3 * this.vol({ x, z }));
    if (Math.hypot(this.p.pos.x - x, this.p.pos.z - z) < 2.4) this.damagePlayer(22, null, { unblockable: true, stun: 0.6 });
    if (auth) for (const e of this.enemies.values()) if (e.state !== 'dead' && Math.hypot(e.pos.x - x, e.pos.z - z) < 2.4) this.damageEnemy(e, 30, null, { stun: 1 });
  }
  addWarn(x, z, r, life) {
    const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.1, r, 32), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.04, z); this.scene.add(m); this.decals.push({ m, life, max: life });
  }
  // ---------------- player update ----------------
  vol(pos) { const d = Math.hypot(pos.x - this.p.pos.x, pos.z - this.p.pos.z); return clamp(1.3 - d / 22, 0.1, 1); }
  updatePlayer(dt) {
    const p = this.p; pollInput();
    const [lx, ly] = In.consumeLook(); this.lookD = [lx, ly];
    const canAct = !p.dead && !p.downed && p.stunT <= 0 && this.phase !== 'ko';
    p.yaw -= lx; p.pitch = clamp(p.pitch - ly, -1.3, 1.25);
    // gentle auto-aim: slowly drifts your view toward the closest enemy in front of you
    if (save.settings.autoAim && !p.dead && this.running) {
      let best = null, ba = 0.75;
      for (const t of this.attackTargets()) { const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z); if (d > WEAPONS[p.weapon].reach + 3.5) continue; const a = angDiff(Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw)), Math.atan2(t.pos.x - p.pos.x, t.pos.z - p.pos.z)); if (Math.abs(a) < ba) { ba = Math.abs(a); best = a; } }
      if (best !== null) p.yaw -= best * Math.min(1, dt * (p.state === 'wind' ? 2.0 : 1.1));
    }
    p.t += dt; p.blockT += dt; p.iframes -= dt; p.dashCD -= dt; p.kickCD -= dt; p.spellCD -= dt; p.hurt = Math.max(0, p.hurt - dt * 3); p.comboT -= dt;
    if (p.stunT > 0) p.stunT -= dt;
    for (const sk of p.skills) sk.cd = Math.max(0, sk.cd - dt); p.buffT -= dt;
    if (p.healT > 0) { p.healT -= dt; p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.15 * dt); }
    if (p.whirlT > 0) { p.whirlT -= dt; p.yaw += dt * 9; this._wt = (this._wt || 0) - dt; if (this._wt <= 0) { this._wt = 0.25; this.aoe(2.6, 10, 5, 0, 'hit'); Snd.play('swing'); } }
    if (p.rushT > 0) { p.rushT -= dt; p.vel.x = -Math.sin(p.yaw) * 15; p.vel.z = -Math.cos(p.yaw) * 15; p.iframes = 0.1; for (const e of this.enemies.values()) if (e.state !== 'dead' && !e._rushed && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 1.6) { e._rushed = true; const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, l = Math.hypot(dx, dz) || 1; this.damageEnemy(e, 18 * (p.dmgMul || 1), Net.id || 'me', { dx: dx / l, dz: dz / l, kb: 12, stun: 1.2 }); this.ui.dmgNum(e.pos, 1.9, 18, false, true); Snd.play('hitH'); this.shake = 0.35; } if (p.rushT <= 0) for (const e of this.enemies.values()) e._rushed = false; }
    const w = WEAPONS[p.weapon], sh = SHIELDS[WEAPONS[p.weapon].twoHand ? 'none' : p.shield];
    const atkHeld = In.attack || In.padAttack, blkHeld = In.block || In.padBlock;
    const atkPressed = atkHeld && !p.attackHeld; p.attackHeld = atkHeld;
    // regen
    const busy = p.state !== 'idle';
    p.st = Math.min(100, p.st + dt * (p.blocking ? 8 : busy ? 10 : 26) * (1 + T('end') * 0.06));
    p.mana = Math.min(p.maxMana, p.mana + dt * 2.2);
    // ----- state machine -----
    if (p.dead) { p.state = 'dead'; }
    else if (p.downed) { p.state = 'idle'; }
    if (canAct) {
      // block
      const wasBlocking = p.blocking;
      p.blocking = blkHeld && (p.state === 'idle' || p.state === 'recover') && p.st > 0;
      if (p.blocking && !wasBlocking) p.blockT = 0;
      if (p.state === 'idle' && !p.blocking) {
        if (atkPressed && this.held) { this.throwHeld(); }
        else if (In.take('throw')) { if (this.held) this.throwHeld(); else this.throwWeapon(); }
        else if (atkPressed && p.st >= w.st * 0.4) {
          if (p.comboT <= 0) p.combo = 0;
          p.state = 'wind'; p.t = 0; p.heavy = false; p.charge = 0;
        } else if (In.take('kick') && p.kickCD <= 0 && p.st >= 12) { p.state = 'kick'; p.t = 0; p.kickHit = false; p.kickCD = 1.4; p.st -= 12; }
        else if (In.take('spell') && p.spellCD <= 0 && p.mana >= 30) { p.state = 'cast'; p.t = 0; p.cast = false; p.spellCD = 2.5; p.mana -= 30; Snd.play('zap', 0.4); }
      }
      if (In.take('dash') && p.dashCD <= 0 && p.st >= 18 && (p.state === 'idle' || p.state === 'recover')) {
        p.dashT = 0.2; p.dashCD = 0.6; p.st -= 18; p.iframes = 0.25; p.state = 'idle';
        let dx = In.mx, dy = In.my; if (!dx && !dy) dy = -1;
        const f = [-Math.sin(p.yaw), -Math.cos(p.yaw)], r = [Math.cos(p.yaw), -Math.sin(p.yaw)];
        p.dashDir = [f[0] * dy + r[0] * dx, f[1] * dy + r[1] * dx]; const l = Math.hypot(...p.dashDir) || 1; p.dashDir = [p.dashDir[0] / l, p.dashDir[1] / l];
        Snd.play('jump'); this.fx.burst('dust', p.pos.x, 0, p.pos.z, 0, 0, 0.6);
      }
      if (In.take('potion') && p.potions > 0 && p.hp < p.maxHp) { p.potions--; p.hp = Math.min(p.maxHp, p.hp + 50); Snd.play('heal'); this.fx.burst('heal', p.pos.x, 0, p.pos.z); this.ui.toast('+50 HP'); }
      if (In.take('use')) this.tryUse();
      for (let i = 0; i < 2; i++) if (In.take('sk' + (i + 1)) && p.skills[i] && p.skills[i].cd <= 0 && p.state === 'idle') this.useSkill(i);
    }
    const wind = w.cd * 0.34, strike = 0.1, rec = w.cd * 0.56;
    switch (p.state) {
      case 'wind': {
        p.k = Math.min(1, p.t / wind);
        if (p.t >= wind) {
          if (atkHeld && p.charge < 1) { p.charge = Math.min(1, p.charge + dt / 0.7); p.heavy = p.charge > 0.25; p.k = 1; }
          else { p.state = 'strike'; p.t = 0; this.playerStrike(); }
        }
        break;
      }
      case 'strike': p.k = p.t / strike; if (p.t >= strike) { p.state = 'recover'; p.t = 0; } break;
      case 'recover': p.k = p.t / rec; if (p.t >= rec) { p.state = 'idle'; p.t = 0; p.combo = (p.combo + 1) % 3; p.comboT = 0.55; p.heavy = false; p.charge = 0; } break;
      case 'kick': p.k = p.t / 0.45; if (p.t > 0.16 && !p.kickHit) { p.kickHit = true; this.playerKick(); } if (p.t >= 0.45) { p.state = 'idle'; } break;
      case 'cast': p.k = p.t / 0.55; if (p.t > 0.22 && !p.cast) { p.cast = true; this.playerSpell(); } if (p.t >= 0.55) p.state = 'idle'; break;
    }
    if (p.stunT > 0 && p.state !== 'dead') { p.state = 'idle'; p.blocking = false; }
    // ----- movement -----
    let mx = In.mx, my = In.my; const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    if (!canAct) { mx *= p.downed ? 0.25 : 0; my *= p.downed ? 0.25 : 0; }
    const sprint = In.sprint && my > 0.3 && p.st > 5 && !p.blocking && p.state === 'idle';
    let sp = (sprint ? 7.4 : 5.0) * sh.speed * (p.spdMul || 1) * (p.slowT > 0 ? 0.55 : 1) * (p.blocking ? 0.45 : 1) * (p.state === 'wind' || p.state === 'cast' ? 0.55 : p.state === 'strike' || p.state === 'kick' ? 0.3 : 1);
    if (isTouch && ml > 0.95 && p.state === 'idle' && !p.blocking) sp *= 1.18;
    if (sprint && ml > 0.1) p.st -= dt * 14;
    const f = [-Math.sin(p.yaw), -Math.cos(p.yaw)], r = [Math.cos(p.yaw), -Math.sin(p.yaw)];
    let vx = (f[0] * my + r[0] * mx) * sp, vz = (f[1] * my + r[1] * mx) * sp;
    if (p.dashT > 0) { p.dashT -= dt; vx = p.dashDir[0] * 15; vz = p.dashDir[1] * 15; }
    const a = p.ground ? (p.icy ? 2.2 : 14) : 3;
    p.vel.x += (vx - p.vel.x) * Math.min(1, dt * a); p.vel.z += (vz - p.vel.z) * Math.min(1, dt * a);
    if (canAct && In.take('jump') && p.ground && p.st >= 8) { p.vel.y = 5.6; p.ground = false; p.st -= 8; Snd.play('jump'); }
    p.vel.y -= 18 * dt; p.pos.addScaledVector(p.vel, dt);
    if (p.pos.y <= 0) { if (!p.ground && p.vel.y < -6) { Snd.play('step', 2); this.fx.burst('dust', p.pos.x, 0, p.pos.z, 0, 0, 0.4); } p.pos.y = 0; p.vel.y = 0; p.ground = true; }
    this.world.collide(p.pos, 0.4);
    for (const e of this.enemies.values()) {
      if (e.state === 'dead') continue; const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz), m = e.radius + 0.4;
      if (d < m && d > 1e-3) { p.pos.x = e.pos.x + dx / d * m; p.pos.z = e.pos.z + dz / d * m; }
    }
    for (const rm of this.remotes.values()) { const dx = p.pos.x - rm.pos.x, dz = p.pos.z - rm.pos.z, d = Math.hypot(dx, dz); if (d < 0.8 && d > 1e-3) { p.pos.x = rm.pos.x + dx / d * 0.8; p.pos.z = rm.pos.z + dz / d * 0.8; } }
    p.speed = Math.hypot(p.vel.x, p.vel.z);
    if (p.ground && p.speed > 1) { p.stepT -= dt * p.speed; if (p.stepT <= 0) { p.stepT = 2.2; Snd.play('step'); } }
    // hazards
    if (!p.dead) this.hazardCheck(p.pos, dmg => this.damagePlayer(dmg, null, { fire: true, unblockable: true }), p);
    // revive teammates
    if (this.mode === 'survival' && this.online && !p.dead && !p.downed) {
      let near = null; for (const rm of this.remotes.values()) if (rm.downed && Math.hypot(rm.pos.x - p.pos.x, rm.pos.z - p.pos.z) < 2) near = rm;
      this.reviveTarget = near;
      if (near && (In.keys.KeyE || this.ui.useHeld)) { p.reviveT += dt; if (p.reviveT > 2.5) { p.reviveT = 0; Net.send(near.id, { k: 'revive' }); this.ui.toast('Revived ' + near.name); } }
      else p.reviveT = 0;
    }
  }
  aoe(r, dmg, kb, stun, fx, cone) {
    const p = this.p; let n = 0;
    for (const t of this.attackTargets()) {
      const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d > r + t.r) continue;
      const nx = dx / (d || 1), nz = dz / (d || 1); n++;
      const dd = dmg * (p.dmgMul || 1) * (p.buffT > 0 ? 1.3 : 1);
      if (t.kind === 'e') { this.damageEnemy(t.o, dd, Net.id || 'me', { dx: nx, dz: nz, kb, stun, heavy: true }); this.ui.dmgNum(t.pos, t.h, Math.round(dd), false, true); }
      else Net.send(t.o.id, { k: 'phit', dmg: dd, dx: nx, dz: nz, kb, stun, from: Net.id });
      this.fx.burst(fx, t.pos.x, 1.2, t.pos.z, nx, nz);
    }
    return n;
  }
  useSkill(i) {
    const p = this.p, sk = p.skills[i], S = SKILLS[sk.id]; sk.cd = S.cd;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    switch (sk.id) {
      case 'rush': p.rushT = 0.55; Snd.play('swingH'); this.fx.burst('dust', p.pos.x, 0, p.pos.z, 0, 0, 1.5); break;
      case 'titan': { p.state = 'kick'; p.t = 0; p.kickHit = true; let best = null, bd = 3.2; for (const t of this.attackTargets()) { const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z); if (d < bd && Math.abs(angDiff(Math.atan2(fx, fz), Math.atan2(t.pos.x - p.pos.x, t.pos.z - p.pos.z))) < 0.9) { bd = d; best = t; } }
        if (best) { const nx = (best.pos.x - p.pos.x) / bd, nz = (best.pos.z - p.pos.z) / bd; if (best.kind === 'e') { this.damageEnemy(best.o, 28 * (p.dmgMul || 1), Net.id || 'me', { dx: nx, dz: nz, kb: 24, stun: 1.6, heavy: true }); best.o._titan = 1.2; } else Net.send(best.o.id, { k: 'phit', dmg: 28, dx: nx, dz: nz, kb: 20, stun: 1, from: Net.id }); Snd.play('hitH'); this.shake = 0.45; this.hitstop = 0.1; this.ui.popText(best.pos, 'TITAN KICK!', '#ffd56a'); } break; }
      case 'quake': this.aoe(4.2, 22, 10, 1.0, 'dust'); this.fx.burst('dust', p.pos.x, 0, p.pos.z, 0, 0, 4); Snd.play('hitH'); this.shake = 0.6; this.addWarn(p.pos.x, p.pos.z, 4.2, 0.35); break;
      case 'whirl': p.whirlT = 1.5; this._wt = 0; break;
      case 'chain': { const eye = new THREE.Vector3(p.pos.x, 1.4, p.pos.z); let from = eye, hit = new Set(); for (let j = 0; j < 5; j++) { let best = null, bd = j ? 6 : 9; for (const e of this.enemies.values()) { if (e.state === 'dead' || hit.has(e)) continue; const d = from.distanceTo(new THREE.Vector3(e.pos.x, 1.4, e.pos.z)); if (d < bd) { bd = d; best = e; } } if (!best) break; hit.add(best); const to = new THREE.Vector3(best.pos.x, 1.3, best.pos.z); this.bolts.add(from, to, 0.35); this.damageEnemy(best, 20 * (p.dmgMul || 1), Net.id || 'me', { stun: 0.8 }); this.ui.dmgNum(best.pos, 1.9, 20, false, true); this.fx.burst('zap', to.x, 1.3, to.z, 0, 0); from = to; } Snd.play('zap'); break; }
      case 'cry': this.aoe(5, 4, 3, 1.8, 'spark'); p.buffT = 6; Snd.play('horn'); this.ui.popText(p.pos.clone().add(new THREE.Vector3(fx * 2, 0, fz * 2)), 'WAR CRY!', '#ff8a3d'); break;
      case 'mend': p.healT = 3; Snd.play('heal'); this.fx.burst('heal', p.pos.x, 0, p.pos.z); break;
    }
  }
  buildProps() {
    for (const pr of this.props || []) this.scene.remove(pr.obj);
    this.props = []; this.held = null;
    const kinds = ['barrel', 'barrel', 'crate', 'crate', 'rock', 'rock', 'log', 'amphora'];
    kinds.forEach((k, i) => { const a = i / kinds.length * Math.PI * 2 + 0.3, d = 9 + (i % 3) * 4; this.addProp(k, Math.cos(a) * d, Math.sin(a) * d); });
  }
  addProp(kind, x, z) {
    let obj; const M2 = (g, c, m = 0) => new THREE.Mesh(g, mat(c, m));
    if (kind === 'barrel') { obj = new THREE.Group(); obj.add(M2(new THREE.CylinderGeometry(0.34, 0.34, 0.9, 14), 0x7a4b22)); for (const y of [-0.3, 0.3]) { const r = M2(new THREE.TorusGeometry(0.35, 0.025, 4, 16), 0x3b3631, 0.5); r.rotation.x = Math.PI / 2; r.position.y = y; obj.add(r); } }
    else if (kind === 'crate') { obj = new THREE.Group(); obj.add(M2(new THREE.BoxGeometry(0.75, 0.75, 0.75), 0x8a5a2b)); const st = M2(new THREE.BoxGeometry(0.78, 0.1, 0.1), 0x5a3a1a); st.rotation.z = 0.78; obj.add(st); }
    else if (kind === 'rock') obj = M2(new THREE.DodecahedronGeometry(0.38, 0), 0x8a8078);
    else if (kind === 'log') { obj = M2(new THREE.CylinderGeometry(0.16, 0.18, 1.5, 10), 0x6a4422); obj.rotation.z = Math.PI / 2; const o = new THREE.Group(); o.add(obj); obj = o; }
    else { obj = new THREE.Group(); const b = M2(new THREE.SphereGeometry(0.3, 14, 10), 0xb5653a); b.scale.y = 1.25; obj.add(b); const n = M2(new THREE.CylinderGeometry(0.08, 0.12, 0.25, 10), 0xb5653a); n.position.y = 0.42; obj.add(n); }
    obj.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const pr = { kind, obj, pos: new THREE.Vector3(x, 0.4, z), vel: new THREE.Vector3(), spin: new THREE.Vector3(), flying: false, dmg: { barrel: 24, crate: 22, rock: 30, log: 34, amphora: 20 }[kind], r: kind === 'log' ? 0.6 : 0.45 };
    obj.position.copy(pr.pos); this.scene.add(obj); this.props.push(pr); return pr;
  }
  throwHeld() {
    const p = this.p, pr = this.held; if (!pr) return;
    const fx = -Math.sin(p.yaw) * Math.cos(p.pitch), fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * Math.cos(p.pitch);
    pr.pos.set(p.pos.x + fx * 0.8, p.pos.y + 1.45, p.pos.z + fz * 0.8); pr.vel.set(fx * 19, fy * 19 + 3.2, fz * 19); pr.spin.set(R(-8, 8), R(-6, 6), R(-8, 8));
    pr.flying = true; pr.owner = Net.id || 'me'; pr.obj.visible = true; this.held = null; this.vm.setHeld(null); Snd.play('throw'); Snd.play('swingH', 0.6);
  }
  throwWeapon() {
    const p = this.p; if (p.weapon === 'fists') return;
    const kind = p.weapon, obj = buildWeapon(kind); obj.traverse(o => { if (o.isMesh) o.castShadow = true; }); this.scene.add(obj);
    const pr = { kind: 'w:' + kind, obj, pos: new THREE.Vector3(), vel: new THREE.Vector3(), spin: new THREE.Vector3(14, 0, 0), flying: true, dmg: WEAPONS[kind].dmg * 2.2 * (p.dmgMul || 1), r: 0.5, weapon: kind, owner: Net.id || 'me' };
    const fx = -Math.sin(p.yaw) * Math.cos(p.pitch), fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * Math.cos(p.pitch);
    pr.pos.set(p.pos.x + fx * 0.8, p.pos.y + 1.45, p.pos.z + fz * 0.8); pr.vel.set(fx * 22, fy * 22 + 2, fz * 22); obj.rotation.y = p.yaw;
    this.props.push(pr); p.weapon = 'fists'; this.applyLoadout(); Snd.play('throw'); this.ui.toast('Weapon thrown! Press ' + (isTouch ? 'USE' : 'E') + ' near it to pick it up');
  }
  updateProps(dt) {
    const p = this.p; this.nearProp = null; let bd = 2.0;
    for (const pr of this.props || []) {
      if (pr === this.held) continue;
      if (pr.flying) {
        pr.vel.y -= 16 * dt; pr.pos.addScaledVector(pr.vel, dt); pr.obj.rotation.x += pr.spin.x * dt; pr.obj.rotation.y += pr.spin.y * dt; pr.obj.rotation.z += pr.spin.z * dt;
        const sp = pr.vel.length();
        if (sp > 5 && pr.dmg) for (const e of this.enemies.values()) {
          if (e.state === 'dead' || e._hitBy === pr) continue;
          if (Math.hypot(e.pos.x - pr.pos.x, e.pos.z - pr.pos.z) < e.radius + pr.r && pr.pos.y < 2.1 * e.def.sc) {
            e._hitBy = pr; const l = Math.hypot(pr.vel.x, pr.vel.z) || 1; const dmg = pr.dmg * Math.min(1.2, sp / 16);
            this.damageEnemy(e, dmg, pr.owner, { dx: pr.vel.x / l, dz: pr.vel.z / l, kb: pr.weapon ? 6 : 11, heavy: true });
            this.ui.dmgNum(e.pos, 1.9, Math.round(dmg), false, true); Snd.play('hitH'); this.hitstop = 0.06; this.shake = Math.max(this.shake, 0.25);
            pr.vel.multiplyScalar(pr.weapon ? 0.15 : -0.3); if (pr.kind === 'crate' || pr.kind === 'amphora') { pr.broken = true; }
          }
        }
        if (pr.pos.y < pr.r * 0.8) { pr.pos.y = pr.r * 0.8; if (Math.abs(pr.vel.y) > 3) { pr.vel.y *= -0.3; this.fx.burst('dust', pr.pos.x, 0, pr.pos.z, 0, 0, 0.5); Snd.play('step', 3); if (pr.kind === 'crate' || pr.kind === 'amphora') pr.broken = true; } else pr.vel.y = 0; pr.vel.x *= 0.8; pr.vel.z *= 0.8; pr.spin.multiplyScalar(0.6); }
        const before = pr.pos.clone(); this.world.collide(pr.pos, pr.r); if (before.distanceToSquared(pr.pos) > 1e-4) { pr.vel.x *= -0.4; pr.vel.z *= -0.4; }
        if (pr.vel.lengthSq() < 0.2 && pr.pos.y <= pr.r * 0.81) { pr.flying = false; pr.spin.set(0, 0, 0); for (const e of this.enemies.values()) if (e._hitBy === pr) e._hitBy = null; }
        pr.obj.position.copy(pr.pos);
        if (pr.broken) { this.fx.burst('dust', pr.pos.x, pr.pos.y, pr.pos.z, 0, 0, 1.2); for (let i = 0; i < 10; i++) this.fx.emit({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z, vx: R(-4, 4), vy: R(1, 5), vz: R(-4, 4), life: R(.6, 1.2), size: R(.08, .16), r: pr.kind === 'crate' ? .55 : .7, gg: pr.kind === 'crate' ? .35 : .4, b: .2, g: 12 }); Snd.play('hit', 0.6); this.scene.remove(pr.obj); pr.dead = true; }
      }
      if (!pr.flying && !pr.dead) { const d = Math.hypot(pr.pos.x - p.pos.x, pr.pos.z - p.pos.z); if (d < bd) { bd = d; this.nearProp = pr; } }
    }
    this.props = (this.props || []).filter(pr => !pr.dead);
    if (this.props.filter(pr => !pr.weapon).length < 5 && Math.random() < dt * 0.2) { const a = R(0, 6.28), d = R(6, 18); this.addProp(pick(['barrel', 'crate', 'rock', 'log', 'amphora']), Math.cos(a) * d, Math.sin(a) * d); }
  }
  tryUse() {
    if (this.held) { this.throwHeld(); return; }
    if (this.nearProp) { const pr = this.nearProp; if (pr.weapon) { this.p.weapon = pr.weapon; this.applyLoadout(); this.scene.remove(pr.obj); pr.dead = true; Snd.play('buy'); this.ui.toast('Picked up ' + WEAPONS[pr.weapon].n); return; } this.held = pr; pr.obj.visible = false; this.vm.setHeld(pr.kind); Snd.play('jump'); return; } if (this.nearWeapon) { const d = this.nearWeapon; if (this.online && !this.isHost) Net.send('host', { k: 'pickreq', id: d.id }); else this.grantDrop(d.id, Net.id || 'me'); } }
  attackTargets() {
    const out = [];
    for (const e of this.enemies.values()) if (e.state !== 'dead' && e.state !== 'spawn' || (e.state === 'spawn' && e.t > 0.6)) if (e.state !== 'dead') out.push({ kind: 'e', o: e, pos: e.pos, r: e.radius, h: 1.75 * e.def.sc, blocking: e.blocking, yaw: e.yaw });
    if (this.mode === 'duel' && this.online) for (const rm of this.remotes.values()) if (!rm.dead) out.push({ kind: 'p', o: rm, pos: rm.pos, r: 0.42, h: 1.8, blocking: rm.blocking, yaw: rm.yaw + Math.PI });
    return out;
  }
  playerStrike() {
    const p = this.p, w = WEAPONS[p.weapon];

    const heavyMul = p.heavy ? 1.6 + p.charge * 0.9 : 1;
    const cost = w.st * (p.heavy ? 1.8 : 1); p.st = Math.max(0, p.st - cost);
    Snd.play(p.heavy || w.twoHand ? 'swingH' : 'swing');
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const cone = w.kind === 'spear' ? 0.42 : w.kind === 'fist' ? 0.6 : 0.9;
    const reach = w.reach + (p.heavy ? 0.25 : 0);
    let list = [];
    for (const t of this.attackTargets()) {
      const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > reach + t.r) continue;
      const ang = Math.abs(angDiff(Math.atan2(fx, fz), Math.atan2(dx, dz)));
      if (ang > cone && d > t.r + 0.3) continue;
      list.push({ t, d, dx: dx / (d || 1), dz: dz / (d || 1), ang });
    }
    list.sort((a, b) => a.d - b.d);
    const maxT = w.kind === 'spear' || w.kind === 'fist' ? 1 : w.twoHand ? 3 : 2;
    list = list.slice(0, maxT);
    let any = false;
    for (const h of list) {
      const t = h.t;
      // headshot: compare aim pitch to head
      const headY = t.h * 0.93, aimPitch = Math.atan2(headY - (p.pos.y + EYE), h.d);
      const head = Math.abs(aimPitch - p.pitch) < 0.16 && h.ang < 0.3;
      let dmg = (w.dmg + (p.dmgAdd || 0)) * (p.dmgMul || 1) * (1 + p.bonusDmg) * (p.buffT > 0 ? 1.3 : 1) * heavyMul * (p.combo === 2 ? 1.3 : 1) * (head ? 1.5 + T('crt') * 0.05 : 1) * R(0.92, 1.08);
      // blocked?
      const facing = Math.abs(angDiff(t.yaw, Math.atan2(-h.dx, -h.dz))) < 1.2;
      if (t.blocking && facing && !(p.heavy && w.twoHand)) {
        if (p.heavy) { dmg *= 0.5; if (t.kind === 'e') { t.o.stunT = 1.0; this.setE(t.o, 'stun'); t.o.blocking = false; } this.ui.popText(t.pos, 'GUARD BREAK', '#ffb347'); }
        else { dmg *= 0.12; this.ui.popText(t.pos, 'BLOCKED', '#cfd8e3'); p.state = 'recover'; p.t = 0; }
        Snd.play('clang'); this.fx.burst('spark', t.pos.x, 1.3, t.pos.z, -h.dx, -h.dz);
      } else {
        Snd.play(p.heavy || w.twoHand ? 'hitH' : 'hit');
        this.fx.burst('blood', t.pos.x, 1.2 + (head ? 0.4 : 0), t.pos.z, h.dx, h.dz, p.heavy ? 1.6 : 1);
        this.fx.burst('hit', t.pos.x - h.dx * 0.3, 1.25, t.pos.z - h.dz * 0.3, h.dx, h.dz);
      }
      if (t.kind === 'e') {
        dmg *= 1 - t.o.armorRed * (1 - (w.pierce || 0));
        const stun = (w.stun && Math.random() < w.stun) ? 1.2 : 0;
        const kb = w.kb * (p.heavy ? 1.8 : 1) * (p.combo === 2 ? 1.4 : 1);
        const real = this.damageEnemy(t.o, dmg, Net.id || 'me', { dx: h.dx, dz: h.dz, kb, heavy: p.heavy, stun });
        if (!this.isHost) this.predictEnemyHit(t.o, dmg);
        this.ui.dmgNum(t.pos, t.h, Math.round(dmg), head, p.heavy);
        if (head) this.ui.popText(t.pos, 'HEADSHOT', '#ffd56a');
        if (stun) this.ui.popText(t.pos, 'STUNNED', '#9ad0ff');
      } else {
        Net.send(t.o.id, { k: 'phit', dmg, dx: h.dx, dz: h.dz, kb: w.kb * (p.heavy ? 1.8 : 1), heavy: p.heavy, from: Net.id });
        this.ui.dmgNum(t.pos, t.h, Math.round(dmg), head, p.heavy);
      }
      this.stats.dmg += dmg; any = true;
    }
    if (any) { this.hitstop = p.heavy ? 0.09 : 0.05; this.shake = Math.max(this.shake, p.heavy ? 0.35 : 0.14); this.ui.hitMarker(); this.world.excite = Math.min(1, this.world.excite + 0.05); }
  }
  predictEnemyHit(e, dmg) { e.hp = Math.max(1, e.hp - Math.round(dmg)); e.flash = 1; }
  playerKick() {
    const p = this.p; Snd.play('swing', 0.7);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const t of this.attackTargets()) {
      const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 2.0 + t.r) continue;
      if (Math.abs(angDiff(Math.atan2(fx, fz), Math.atan2(dx, dz))) > 0.75) continue;
      const nx = dx / d, nz = dz / d; Snd.play('kick'); this.fx.burst('dust', t.pos.x, 0.2, t.pos.z, nx, nz, 0.8);
      const heavyFoe = t.kind === 'e' && (t.o.def.heavy || t.o.def.boss);
      if (t.kind === 'e') { this.damageEnemy(t.o, 6, Net.id || 'me', { dx: nx, dz: nz, kb: heavyFoe ? 4 : 11, stun: heavyFoe ? 0.3 : 0.75 }); this.ui.dmgNum(t.pos, t.h, 6, false, false); }
      else Net.send(t.o.id, { k: 'phit', dmg: 6, dx: nx, dz: nz, kb: 11, kick: true, from: Net.id });
      this.shake = Math.max(this.shake, 0.2); this.hitstop = 0.05;
    }
  }
  playerSpell() {
    const p = this.p; const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const eye = new THREE.Vector3(p.pos.x + fx * 0.6, p.pos.y + 1.35, p.pos.z + fz * 0.6);
    Snd.play('zap'); let hits = 0;
    for (const t of this.attackTargets()) {
      const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 8 || Math.abs(angDiff(Math.atan2(fx, fz), Math.atan2(dx, dz))) > 0.55) continue;
      const nx = dx / d, nz = dz / d; hits++;
      const tp = new THREE.Vector3(t.pos.x, 1.2, t.pos.z);
      this.bolts.add(eye, tp, 0.3); this.bolts.add(eye, tp, 0.2);
      this.fx.burst('zap', t.pos.x, 1.2, t.pos.z, nx * 0.2, nz * 0.2);
      const dmg = 24 * (1 + p.bonusDmg * 0.5);
      if (t.kind === 'e') { this.damageEnemy(t.o, dmg, Net.id || 'me', { dx: nx, dz: nz, kb: 7, stun: 1.3 }); this.ui.dmgNum(t.pos, t.h, Math.round(dmg), false, true); }
      else Net.send(t.o.id, { k: 'phit', dmg, dx: nx, dz: nz, kb: 7, stun: 0.9, from: Net.id });
    }
    if (!hits) { this.bolts.add(eye, new THREE.Vector3(eye.x + fx * 8, 0.8, eye.z + fz * 8), 0.3); this.fx.burst('zap', eye.x + fx * 4, 1, eye.z + fz * 4, fx, fz, 0.6); }
    this.shake = Math.max(this.shake, 0.25);
    if (this.online) Net.send('all', { k: 'bolt', x: eye.x, y: eye.y, z: eye.z, fx, fz });
  }
  // damage to local player
  damagePlayer(dmg, from, o = {}) {
    const p = this.p; if (p.dead || p.downed || this.phase === 'ko' || this.phase === 'shop' || this.phase === 'intro') return;
    if (p.iframes > 0 && !o.fire) return;
    const sh = SHIELDS[WEAPONS[p.weapon].twoHand ? 'none' : p.shield];
    let dx = 0, dz = 0;
    if (from) { dx = p.pos.x - from.x; dz = p.pos.z - from.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
    if (p.blocking && from && !o.unblockable) {
      const face = Math.abs(angDiff(Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw)), Math.atan2(-dx, -dz))) < 1.3;
      if (face) {
        if (p.blockT < sh.parry && !o.proj) {
          Snd.play('parry'); this.fx.burst('spark', p.pos.x - dx * 0.8, 1.3, p.pos.z - dz * 0.8, -dx, -dz, 1.5);
          this.ui.popText(p.pos.clone().addScaledVector(new THREE.Vector3(-dx, 0, -dz), 1.2), 'PARRY!', '#9ad0ff'); this.slowmo = 0.35; p.st = Math.min(100, p.st + 15);
          if (o.eid) { const e = this.enemies.get(o.eid); if (this.isHost && e) { e.stunT = 1.5; this.setE(e, 'stun'); } else if (this.online) Net.send('host', { k: 'parry', eid: o.eid }); }
          return;
        }
        Snd.play('clang'); this.fx.burst('spark', p.pos.x - dx * 0.7, 1.3, p.pos.z - dz * 0.7, -dx, -dz);
        p.st -= dmg * 2.2 * sh.st * (o.heavy ? 1.6 : 1);
        if (p.st <= 0) { p.st = 0; p.stunT = 0.8; p.blocking = false; this.ui.popText(p.pos, 'GUARD BROKEN', '#ff6a4a'); }
        else { dmg *= 1 - sh.block; this.shake = Math.max(this.shake, 0.12); p.vel.x += dx * 2; p.vel.z += dz * 2; }
      }
    }
    dmg *= 1 - (p.armorRed || 0);
    dmg = Math.max(1, Math.round(dmg));
    p.hp -= dmg; p.hurt = 1; this.shake = Math.max(this.shake, 0.3); Snd.play('hurt');
    if (o.kb && from) { p.vel.x += dx * o.kb * 0.6; p.vel.z += dz * o.kb * 0.6; }
    if (o.stun) p.stunT = Math.max(p.stunT, o.stun);
    this.ui.damageFlash(dx, dz, p.yaw);
    if (p.hp <= 0) { p.hp = 0; this.playerDown(); }
  }
  playerDown() {
    const p = this.p;
    if (this.mode === 'survival' && this.online && [...this.remotes.values()].some(r => !r.dead && !r.downed)) { p.downed = true; this.ui.toast('You are down! A teammate can revive you'); }
    else { p.dead = true; }
    Snd.play('die');
    this.sendState(true);
    if (this.mode === 'duel') { if (this.online) Net.send('all', { k: 'pdead', id: Net.id }); if (!this.online || this.isHost) this.duelRoundEnd(1); }
    else if (!this.online) this.gameOver();
    else this.checkTeamWipe();
  }
  // ---------------- modes ----------------
  nextWave() {
    if (!this.isHost) return;
    this.wave++; const n = this.wave;
    const pc = this.online ? 1 + [...this.remotes.values()].length : 1;
    let budget = (6 + n * 3.4) * (1 + 0.6 * (pc - 1));
    const pool = [['brawler', 1, 1], ['clubman', 1.5, 1], ['sword', 2.5, 2], ['spear', 2.6, 3], ['javelin', 3, 4], ['axe', 3.6, 5], ['brute', 7, 6]].filter(x => x[2] <= n);
    const q = [];
    if (n % 5 === 0) { q.push('champion'); budget *= 0.55; }
    while (budget > 0.9) { const c = pick(pool.filter(x => x[1] <= budget + 0.5)) || pool[0]; q.push(c[0]); budget -= c[1]; }
    this.spawnQ = q.sort(() => Math.random() - 0.5);
    if (n % 5 === 0) { this.spawnQ = this.spawnQ.filter(x => x !== 'champion'); this.spawnQ.unshift('champion'); }
    this.waveTotal = this.spawnQ.length; this.waveKilled = 0; this.spawnT = 2.5;
    this.phase = 'intro'; this.phaseT = 0;
    this.broadcastWave();
    this.ui.banner('WAVE ' + n, n % 5 === 0 ? 'A CHAMPION ENTERS THE ARENA' : 'SURVIVE!'); Snd.play('horn');
  }
  broadcastWave() { if (this.online && this.isHost) Net.send('all', { k: 'wave', n: this.wave, killed: this.waveKilled, total: this.waveTotal, phase: this.phase }); }
  updateSurvival(dt) {
    this.phaseT += dt;
    if (!this.isHost) return;
    const pc = this.online ? 1 + this.remotes.size : 1;
    if (this.phase === 'intro' && this.phaseT > 2.5) { this.phase = 'fight'; this.phaseT = 0; this.broadcastWave(); }
    if (this.phase === 'fight') {
      const alive = [...this.enemies.values()].filter(e => e.state !== 'dead').length;
      const maxAlive = Math.min(3 + Math.floor(this.wave / 2), 8) + (pc - 1) * 2;
      this.spawnT -= dt;
      if (this.spawnQ.length && alive < maxAlive && this.spawnT <= 0) {
        const type = this.spawnQ.shift(); const g = pick(this.world.gates);
        g.target = 1; clearTimeout(g._c); g._c = setTimeout(() => g.target = 0, 3500); Snd.play('gate', 0.6);
        const pos = new THREE.Vector3(Math.cos(g.a) * (ARENA_R + 1.0), 0, Math.sin(g.a) * (ARENA_R + 1.0));
        this.spawnEnemy(type, this.wave, pos);
        this.spawnT = R(0.8, 2.0) / Math.sqrt(pc);
      }
      if (!this.spawnQ.length && alive === 0) {
        this.phase = 'clear'; this.phaseT = 0; this.stats.waves = this.wave;
        this.ui.banner('WAVE ' + this.wave + ' CLEARED', 'The crowd roars!'); Snd.play('cheer'); this.world.excite = 1;
        this.broadcastWave(); this.onWaveClear();
      }
      if (this._lastWaveSend === undefined || this.phaseT - this._lastWaveSend > 1) { this._lastWaveSend = this.phaseT; this.broadcastWave(); }
    }
    if (this.phase === 'clear' && this.phaseT > 2.5) {
      if (this.stageWon && !this.online) { this.phase = 'over'; this.finish({ mode: 'survival', wave: this.wave + 1, stageClear: true }); return; }
      this.phase = 'shop'; this.phaseT = 0; this.broadcastWave(); this.ui.openShop(this.wave);
      if (this.pendingSkill) { this.pendingSkill = false; this.ui.skillPick(); }
    }
    if (this.phase === 'shop') {
      const limit = this.online ? 25 : 1e9;
      if (this.phaseT > limit || this._shopDone) { this._shopDone = false; this.ui.closeShop(); this.nextWave(); }
    }
  }
  onWaveClear() {
    const p = this.p;
    save.play.secs = save.play.secs; 
    if (this.stageMode && this.wave >= (ARENAS.find(a => a.id === this.arenaId)?.waves || 15)) { this.stageWon = true; }
    if (this.wave % 8 === 0) this.pendingSkill = true;
    if (p.downed || (p.dead && this.online)) { p.downed = false; p.dead = false; p.hp = Math.round(p.maxHp * 0.4); this.ui.toast('Revived!'); }
    p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.25)); p.mana = p.maxMana;
    const bonus = 10 + this.wave * 4; p.coins += bonus; this.stats.coinsEarned += bonus; this.ui.toast('+' + bonus + ' coins wave bonus');
  }
  learnSkill(id, replaceIdx) { const p = this.p; const sk = { id, cd: 0 }; if (p.skills.length < 2) p.skills.push(sk); else p.skills[replaceIdx ?? 0] = sk; this.ui.toast('New skill: ' + SKILLS[id].n); }
  shopDone() { if (this.isHost) this._shopDone = true; else Net.send('host', { k: 'ready' }); }
  checkTeamWipe() {
    if (!this.isHost) return;
    const meOut = this.p.dead || this.p.downed;
    const all = meOut && [...this.remotes.values()].every(r => r.dead || r.downed);
    if (all) { Net.send('all', { k: 'over', wave: this.wave }); this.gameOver(); }
  }
  gameOver() {
    if (this.phase === 'over') return;
    this.phase = 'over'; this.stats.waves = Math.max(0, this.wave - 1);
    setTimeout(() => this.finish({ mode: 'survival', wave: this.wave }), 1800);
    this.ui.banner('DEFEATED', 'You fell on wave ' + this.wave);
  }
  duelRoundEnd(loserSide) { // 0 = enemy/remote lost, 1 = local player lost
    if (this.phase === 'ko') return;
    this.phase = 'ko'; this.phaseT = 0;
    if (loserSide === 0) this.wins[0]++; else this.wins[1]++;
    const iWon = loserSide === 0;
    this.ui.banner(iWon ? 'VICTORY' : 'K.O.', iWon ? 'Round ' + this.round + ' is yours' : 'You lost round ' + this.round);
    Snd.play('cheer'); this.slowmo = 1.0; this.world.excite = 1;
    if (this.online) Net.send('all', { k: 'round', wins: [this.wins[1], this.wins[0]], round: this.round });
    setTimeout(() => this.nextRound(), 2600);
  }
  nextRound() {
    if (!this.running) return;
    if (this.wins[0] >= 2 || this.wins[1] >= 2) { this.finish({ mode: 'duel', won: this.wins[0] >= 2 }); return; }
    this.round++; this.phase = 'intro'; this.phaseT = 0;
    for (const e of this.enemies.values()) this.scene.remove(e.model.root);
    this.enemies.clear();
    this.resetDuelPositions(); this.applyLoadout(); this.p.hp = this.p.maxHp;
    if (!this.online) this.spawnDuelOpponent();
    if (this.online && this.isHost) Net.send('all', { k: 'nround', round: this.round, wins: [this.wins[1], this.wins[0]] });
    this.ui.banner('ROUND ' + this.round, 'FIGHT!'); Snd.play('horn');
  }
  updateDuel(dt) {
    this.phaseT += dt;
    if (this.phase === 'intro' && this.phaseT > 2.2) this.phase = 'fight';
    if (this.phase === 'intro') { for (const e of this.enemies.values()) e.atkCD = 0.8; }
  }
  finish(res) {
    if (!this.running) return;
    this.running = false; In.enabled = false; document.exitPointerLock?.();
    const s = this.stats; res.kills = s.kills; res.dmg = Math.round(s.dmg); res.coins = s.coinsEarned;
    if (res.mode === 'survival') { res.waves = Math.max(0, (res.wave || 1) - 1); }
    this.ui.results(res, this.opts);
  }
  // ---------------- networking ----------------
  setupNet() {
    Net.on('m', m => this.onNet(m.from, m.d));
    Net.on('left', m => { const r = this.remotes.get(m.id); if (r) { this.scene.remove(r.model.root); this.remotes.delete(m.id); this.ui.toast(r.name + ' left'); if (this.running && this.mode === 'duel') this.finish({ mode: 'duel', won: true, forfeit: true }); else if (this.running) this.checkTeamWipe(); } });
    Net.on('closed', () => { if (this.running && this.online) { this.ui.toast('Connection lost'); this.running = false; this.ui.results({ mode: this.mode, disconnected: true, kills: this.stats?.kills || 0, coins: this.stats?.coinsEarned || 0, waves: Math.max(0, (this.wave || 1) - 1) }, this.opts); } });
    Net.on('hostgone', () => { if (this.running) { this.ui.toast('Host left the game'); this.running = false; this.ui.results({ mode: this.mode, disconnected: true, kills: this.stats?.kills || 0, coins: this.stats?.coinsEarned || 0, waves: Math.max(0, (this.wave || 1) - 1) }, this.opts); } });
  }
  makeRemoteModel(r) { if (r.model) this.scene.remove(r.model.root); const m = makeModel(r.look); this.scene.add(m.root); return m; }
  ensureRemote(id, look, name) {
    let r = this.remotes.get(id);
    if (!r) {
      r = { id, name: name || 'Player', look: look || playerLook(), pos: new THREE.Vector3(), tpos: new THREE.Vector3(), yaw: 0, tyaw: 0, hp: 100, mhp: 100, anim: 'idle', k: 0, blocking: false, downed: false, dead: false };
      r.model = this.makeRemoteModel(r); this.remotes.set(id, r);
    }
    return r;
  }
  onNet(from, d) {
    if (!d) return;
    switch (d.k) {
      case 'ps': {
        const r = this.ensureRemote(from, d.look, d.n);
        r.tpos.set(d.x, d.y, d.z); r.tyaw = d.yaw + Math.PI; r.anim = d.a; r.k = d.kk; r.blocking = d.b; r.hp = d.hp; r.mhp = d.mhp; r.downed = d.dn; r.dead = d.dd; r.speed = d.sp; r.combo = d.c;
        if (r.first === undefined) { r.first = 1; r.pos.copy(r.tpos); }
        break;
      }
      case 'look': { const r = this.ensureRemote(from, d.look, d.name); r.look = d.look; r.name = d.name; r.model = this.makeRemoteModel(r); break; }
      case 'espawn': if (!this.isHost) { const e = this.spawnEnemy(d.type, d.lvl, new THREE.Vector3(d.x, 0, d.z), { id: d.id, look: d.look, name: d.name, state: d.st, remote: true, duel: d.duel }); } break;
      case 'rag': if (!this.isHost) { const e = this.enemies.get(d.id); if (e) { e.rag = { vx: d.vx, vz: d.vz, vy: d.vy, y: 0.05, spin: d.sp, tilt: 0, phase: 'fly', t: 0, dead: e.state === 'dead', ax: 0, az: 0, bounces: 0 }; const l = Math.hypot(d.vx, d.vz) || 1; e.rag.ax = d.vz / l; e.rag.az = -d.vx / l; } } break;
      case 'es': if (!this.isHost) for (const a of d.e) { const e = this.enemies.get(a[0]); if (!e || e.state === 'dead' || e.rag) continue; e.tpos.set(a[1], 0, a[2]); e.tyaw = a[3]; const s = STATES[a[4]]; if (s !== e.state) { e.state = s; e.t = 0; } e.k = a[5]; e.hp = a[6]; e.blocking = s === 'block'; } break;
      case 'edie': if (!this.isHost) { const e = this.enemies.get(d.id); if (e && e.state !== 'dead') { e.hp = 0; this.setE(e, 'dead'); e.deadT = 0; e.model.fallDir = d.fd; e.model.fallSide = d.fs; e.vel.set(d.dx * 3, 0, d.dz * 3); Snd.play('die', this.vol(e.pos)); this.world.excite = Math.min(1, this.world.excite + 0.3); this.onEnemyDeath(e, d.by); } } break;
      case 'wave': if (!this.isHost) { const prev = this.phase; if (d.n !== this.wave && d.phase === 'intro') { this.ui.banner('WAVE ' + d.n, d.n % 5 === 0 ? 'A CHAMPION ENTERS THE ARENA' : 'SURVIVE!'); Snd.play('horn'); } this.wave = d.n; this.waveKilled = d.killed; this.waveTotal = d.total; this.phase = d.phase; if (d.phase === 'clear' && prev !== 'clear') { this.ui.banner('WAVE ' + d.n + ' CLEARED', 'The crowd roars!'); Snd.play('cheer'); this.stats.waves = d.n; this.onWaveClear(); } if (d.phase === 'shop' && prev !== 'shop') { this.phaseT = 0; this.ui.openShop(d.n); if (d.n % 8 === 0) this.ui.skillPick(); } if (d.phase !== 'shop' && prev === 'shop') this.ui.closeShop(); } break;
      case 'ready': if (this.isHost) { this._ready = (this._ready || new Set()); this._ready.add(from); } break;
      case 'drop': if (!this.isHost) this.spawnDrop(d.kind, d.x, d.z, d.id); break;
      case 'picked': if (!this.isHost) { this.removeDrop(d.id); if (d.by === Net.id) this.applyDrop(d.kind); } break;
      case 'pickreq': if (this.isHost && this.drops.has(d.id)) this.grantDrop(d.id, from); break;
      case 'proj': if (!this.isHost) this.spawnProj(new THREE.Vector3(d.x, d.y, d.z), new THREE.Vector3(d.vx, d.vy, d.vz), 0, null); break;
      case 'bolt': { const e = new THREE.Vector3(d.x, d.y, d.z); this.bolts.add(e, new THREE.Vector3(d.x + d.fx * 7, 1, d.z + d.fz * 7), 0.25); Snd.play('zap', 0.5); break; }
      case 'hit': if (this.isHost) { const e = this.enemies.get(d.eid); if (e) { this.damageEnemy(e, d.dmg, from, d); if (!d.fire && !d.wall) { this.fx.burst('blood', e.pos.x, 1.2, e.pos.z, d.dx, d.dz); Snd.play('hit', this.vol(e.pos)); } } } break;
      case 'parry': if (this.isHost) { const e = this.enemies.get(d.eid); if (e && e.state !== 'dead') { e.stunT = 1.5; this.setE(e, 'stun'); } } break;
      case 'edmg': this.damagePlayer(d.dmg, { x: d.x, z: d.z }, { eid: d.eid, kb: d.kb, heavy: d.heavy, proj: d.proj }); break;
      case 'phit': if (this.mode === 'duel' && this.phase === 'fight') { const r = this.remotes.get(from); this.damagePlayer(d.dmg, r ? r.pos : null, { kb: d.kb, heavy: d.heavy, stun: d.stun }); } break;
      case 'pdead': if (this.isHost && this.mode === 'duel') this.duelRoundEnd(0); break;
      case 'round': if (!this.isHost) { this.wins = d.wins; this.phase = 'ko'; const iWon = this.p.hp > 0; this.ui.banner(iWon ? 'VICTORY' : 'K.O.', iWon ? 'Round ' + d.round + ' is yours' : 'You lost round ' + d.round); Snd.play('cheer'); this.slowmo = 1; } break;
      case 'nround': if (!this.isHost) { this.wins = d.wins; this.round = d.round; if (this.wins[0] >= 2 || this.wins[1] >= 2) return; this.phase = 'intro'; this.phaseT = 0; this.resetDuelPositions(); this.applyLoadout(); this.p.hp = this.p.maxHp; this.ui.banner('ROUND ' + d.round, 'FIGHT!'); Snd.play('horn'); } break;
      case 'mend': if (!this.isHost) this.finish({ mode: 'duel', won: d.winner === Net.id }); break;
      case 'revive': if (this.p.downed) { this.p.downed = false; this.p.hp = Math.round(this.p.maxHp * 0.4); this.ui.toast('You were revived!'); Snd.play('heal'); } break;
      case 'over': if (!this.isHost) this.gameOver(); break;
      case 'gust': this.gust = { x: d.x, z: d.z, t: 2.2 }; this.ui.toast('🌬️ Wind gust!'); break;
      case 'strike': this.addWarn(d.x, d.z, 2.4, 1.3); setTimeout(() => this.lightning(d.x, d.z, false), 1300); break;
    }
  }
  sendState(force) {
    if (!this.online) return;
    const now = performance.now(); if (!force && now - (this._lastPs || 0) < 50) return; this._lastPs = now;
    const p = this.p;
    Net.send('all', { k: 'ps', x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2), yaw: +p.yaw.toFixed(3), a: p.dead ? 'dead' : p.downed ? 'downed' : p.state, kk: +(p.k || 0).toFixed(2), b: p.blocking, hp: Math.round(p.hp), mhp: p.maxHp, dn: p.downed, dd: p.dead, sp: +p.speed.toFixed(1), c: p.combo, n: save.name, look: this._sentLook ? undefined : this.look() });
    this._sentLook = true;
  }
  sendEnemies() {
    if (!this.online || !this.isHost) return;
    const now = performance.now(); if (now - (this._lastEs || 0) < 66) return; this._lastEs = now;
    const e = []; for (const o of this.enemies.values()) if (o.state !== 'dead') e.push([o.id, +o.pos.x.toFixed(2), +o.pos.z.toFixed(2), +o.yaw.toFixed(2), STATES.indexOf(o.state), +(o.k || 0).toFixed(2), Math.round(o.hp)]);
    Net.send('all', { k: 'es', e });
  }
  // ---------------- per-frame ----------------
  update(dt) {
    this.world.update(dt); Snd.crowd(this.world.excite);
    if (!this.running) { this.updateMenu(dt); return; }
    if (this.paused && !this.online) return;
    if (this.hitstop > 0) { this.hitstop -= dt; dt *= 0.08; }
    if (this.slowmo > 0) { this.slowmo -= dt; dt *= 0.35; }
    if (!this.paused) this.updatePlayer(dt); else { this.lookD = [0, 0]; }
    if (this.mode === 'survival') this.updateSurvival(dt); else this.updateDuel(dt);
    this.updateWeather(dt);
    if (!this.isHost && this.gust) { this.gust.t -= dt; this.p.vel.x += this.gust.x * 9 * dt; this.p.vel.z += this.gust.z * 9 * dt; if (this.gust.t <= 0) this.gust = null; }
    if (this.phase === 'fight' && !this.paused) { save.play.secs = (save.play.secs || 0) + dt; }
    if (this.phase !== 'intro' || this.mode === 'survival') this.updateEnemies(dt);
    // client-side enemy interpolation
    if (!this.isHost) for (const e of this.enemies.values()) if (e.state !== 'dead' && !e.rag) { e.pos.x += (e.tpos.x - e.pos.x) * Math.min(1, dt * 12); e.pos.z += (e.tpos.z - e.pos.z) * Math.min(1, dt * 12); e.yaw += angDiff(e.yaw, e.tyaw) * Math.min(1, dt * 12); }
    this.updateProjs(dt); this.updateDrops(dt); this.updateProps(dt);
    // remotes
    for (const r of this.remotes.values()) {
      r.pos.lerp(r.tpos, Math.min(1, dt * 14)); r.yaw += angDiff(r.yaw, r.tyaw) * Math.min(1, dt * 14);
      r.model.root.position.copy(r.pos); r.model.root.rotation.y = r.yaw;
      const rdx = r.pos.x - (r._px ?? r.pos.x), rdz = r.pos.z - (r._pz ?? r.pos.z); r._px = r.pos.x; r._pz = r.pos.z; if (Math.hypot(rdx, rdz) > 0.005) r._mr = angDiff(r.yaw, Math.atan2(rdx, rdz));
      r.model.animate(dt, { moveRel: r._mr || 0, speed: r.speed || 0, state: r.anim === 'downed' ? 'downed' : r.anim, k: r.k, blocking: r.blocking, combat: true, dead: r.dead, kind: WEAPONS[r.look.weapon]?.kind });
    }
    // enemy models
    for (const e of this.enemies.values()) {
      const mdx = e.pos.x - (e._px ?? e.pos.x), mdz = e.pos.z - (e._pz ?? e.pos.z); e._px = e.pos.x; e._pz = e.pos.z;
      const vel = dt > 0 ? Math.hypot(mdx, mdz) / dt : 0; e._vs = (e._vs || 0) + (vel - (e._vs || 0)) * Math.min(1, dt * 10);
      if (vel > 0.3) e._mr = angDiff(e.yaw, Math.atan2(mdx, mdz));
      e.model.root.position.copy(e.pos); e.model.root.rotation.set(0, e.yaw, 0);
      if (e.rag) { e.model.root.position.y = e.rag.y; if (e.rag.phase === 'fly' || e.rag.phase === 'slide') { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(e.rag.ax, 0, e.rag.az), e.rag.tilt); e.model.root.quaternion.premultiply(q); } }
      const st = e.state; e.flash = Math.max(0, (e.flash || 0) - dt * 5);
      const a = { speed: st === 'dead' ? 0 : e._vs, moveRel: e._mr || 0, hitFlash: e.flash, combat: st !== 'spawn' && st !== 'cheer', dead: st === 'dead', kind: WEAPONS[e.def.w].kind, blocking: e.blocking };
      if (e.rag) { a.state = e.rag.phase === 'getup' ? 'getup' : e.rag.phase === 'lie' ? 'lie' : 'fly'; a.k = e.rag.phase === 'getup' ? e.rag.t / 0.9 : 0; a.dead = false; a.speed = 0; }
      else if (st === 'wind') { a.state = 'wind'; a.k = e.k; } else if (st === 'strike') { a.state = 'strike'; a.k = e.k; } else if (st === 'recover') { a.state = 'recover'; a.k = e.k; }
      else if (st === 'hit') { a.state = 'hit'; a.k = e.t / 0.32; } else if (st === 'stun') a.state = 'stun'; else if (st === 'throw') { a.state = 'throw'; a.k = e.k; }
      else if (st === 'slam') { a.state = 'slam'; a.k = e.k; } else if (st === 'cheer') a.state = 'cheer'; else if (st === 'charge') { a.speed = e.k ? 12 : 0; } else if (st === 'roll') { a.state = 'roll'; a.k = e.k; }
      e.model.animate(dt, a);
    }
    for (const dcl of this.decals) { dcl.life -= dt; dcl.m.material.opacity = 0.15 + 0.35 * (1 - dcl.life / dcl.max); dcl.m.scale.setScalar(0.3 + 0.7 * (1 - dcl.life / dcl.max)); if (dcl.life <= 0) this.scene.remove(dcl.m); }
    this.decals = this.decals.filter(d => d.life > 0);
    // hazard fx
    for (const h of this.world.hazards) { if (h.active) { if (!h.wasActive) Snd.play('fire', this.vol({ x: h.x, z: h.z })); if (Math.random() < 0.7) this.fx.burst('fire', h.x, 0, h.z, 0, 0, 0.3); } h.wasActive = h.active; }
    this.fx.update(dt); this.bolts.update(dt);
    this.sendState(); this.sendEnemies();
  }
  updateMenu(dt) {
    this.menuCam.a += dt * 0.08;
    const m = this.previewModel; if (m) { m.root.rotation.y = Math.sin(this.menuCam.a * 2) * 0.5 + 0.3; m.animate(dt, { speed: 0, combat: false, state: 'idle' }); }
    this.fx.update(dt);
  }
  render() {
    const p = this.p, cam = this.cam;
    if (this.running) {
      const sh = this.shake * save.settings.shake; this.shake = Math.max(0, this.shake - 1 / 60 * 2.2);
      const eyeY = p.downed ? 0.6 : p.dead ? 0.35 : EYE;
      cam.position.set(p.pos.x + (Math.random() - .5) * sh * 0.15, p.pos.y + eyeY + (Math.random() - .5) * sh * 0.12, p.pos.z + (Math.random() - .5) * sh * 0.15);
      cam.rotation.set(p.pitch + (p.hurt * 0.03), p.yaw, p.dead ? 0.6 : (Math.random() - .5) * sh * 0.04);
      if (cam.fov !== save.settings.fov) { cam.fov = save.settings.fov; cam.updateProjectionMatrix(); this.vm.resize(cam.aspect, cam.fov); }
    } else {
      const a = this.menuCam.a; cam.position.set(Math.sin(a * 0.5) * 1.2 + 0.6, 1.55, 3.6); cam.lookAt(0.3, 1.15, 0);
    }
    this.r.autoClear = true;
    if (this.composer) { const rp = this.composer.passes[0]; rp.camera = cam; if (this.aoPass) this.aoPass.camera = cam; this.composer.render(); } else this.r.render(this.scene, cam);
    if (this.running && !p.dead) {
      const st = { anim: p.state === 'idle' ? '' : p.state, k: p.k, combo: p.combo, speed: p.speed, ground: p.ground, blocking: p.blocking, heavy: p.heavy, charge: p.charge, hurt: p.hurt, mana: p.mana >= 30 ? 1 : 0 };
      this.vm.update(1 / 60, st, this.lookD || [0, 0]);
      this.r.autoClear = false; this.r.clearDepth(); this.r.render(this.vm.scene, this.vm.cam);
    }
  }
  resize(w, h) { this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.vm.resize(w / h, this.cam.fov); this.fx.setScale(h); }
}
