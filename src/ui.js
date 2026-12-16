// Menus, HUD, shop, battle pass, results
import * as THREE from 'three';
import { WEAPONS, WEAPON_KEYS, SHIELDS, SHIELD_KEYS, ARMORS, LADDER, OUTFITS, WSKINS, PASS, PASS_XP, LEVEL_REWARDS, xpForLevel, save, persist, VERSION } from './data.js';
import { Snd } from './fx.js';
import { In, isTouch } from './input.js';
import { Net } from './net.js';
import { save as _s } from './data.js';
import { ARENAS, ensureMeta, itemById, upgradeCost, MAX_LVL, DAILY, PLAYTIME, STAGE_REWARDS, dayKey, grantReward, T as TL, talentPointsTotal, talentPointsSpent } from './meta.js';
import { SKILLS } from './game.js';

const $ = s => document.querySelector(s);
const fmt = n => n >= 10000 ? (n / 1000).toFixed(1) + 'k' : '' + n;
const WICON = { fists: '👊', club: '🏏', gladius: '🗡️', spatha: '⚔️', axe: '🪓', mace: '🔨', spear: '🔱', hammer: '🔨', sunblade: '☀️' };

export class UI {
  constructor() {
    this.el = $('#ui'); this.ov = $('#ov'); this.octx = this.ov.getContext('2d');
    this.nums = []; this.pops = [];
    this.el.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; Snd.init(); Snd.play('ui'); this.act(b.dataset.a, b.dataset.v, b); });
    $('#pauseBtn').addEventListener('click', () => this.pause());
    const use = $('#tbUse'); use.addEventListener('touchstart', () => this.useHeld = true); use.addEventListener('touchend', () => this.useHeld = false);
  }
  bind(game) { this.g = game; }
  show(html, cls = '') { this.el.className = ''; this.el.innerHTML = `<div class="panel ${cls}">${html}</div>`; }
  hide() { this.el.className = 'off'; this.el.innerHTML = ''; }
  profileBar() {
    const need = xpForLevel(save.level);
    return `<div class="bar"><div class="row"><span class="chip">👤 ${esc(save.name)}</span><span class="chip">LV ${save.level} <span style="display:inline-block;width:70px;vertical-align:middle" class="xpbar"><i style="width:${Math.min(100, save.xp / need * 100)}%"></i></span></span></div>
      <div class="row"><span class="chip gold">◉ ${fmt(save.gold)}</span><span class="chip" style="color:#9ad8ff">◆ ${save.gems}</span></div></div>`;
  }
  // ================= MENUS =================
  menu() {
    this.inGame(false);
    this.show(`${this.profileBar()}
      <div class="title">SANDBLADE</div><div class="sub">— Arena of the Setting Sun —</div>
      <div class="menu">
        <button class="btn mode" data-a="duelMenu"><span class="ic">⚔️</span><span class="nm">1 v 1</span><span class="ds">Champion ladder · quick duel · online duel</span></button>
        <button class="btn mode red" data-a="solo"><span class="ic">🔥</span><span class="nm">Solo Survival</span><span class="ds">Endless waves · shop · bosses · best: wave ${save.bestWave}</span></button>
        <button class="btn mode dark" data-a="mpMenu"><span class="ic">🛡️</span><span class="nm">Multiplayer Survival</span><span class="ds">2–4 players online, PC & phone</span></button>
      </div>
      <div class="row" style="margin-top:14px">
        <button class="btn dark" data-a="armory">🏛 Armory</button>
        <button class="btn dark" data-a="pass">🎖 Battle Pass ${this.passClaimable() ? '<span style="color:#ffd56a">●</span>' : ''}</button>
        <button class="btn dark" data-a="settings">⚙ Settings</button>
      </div>
      <div class="credit">made by Ulian Voskoboynikov · v${VERSION}</div>`, 'clear');
    Net.wake();
  }
  duelMenu() {
    const rungs = LADDER.map((l, i) => `<div class="rung ${i < save.ladder ? 'done' : i === save.ladder ? 'next' : ''}">#${i + 1}<b>${esc(l.n)}</b>LV ${l.lvl + save.prestige * 6}</div>`).join('');
    this.show(`<h2>1 v 1</h2>
      <h3>Champion Ladder ${save.prestige ? '· Prestige ' + save.prestige : ''}</h3><div class="ladder">${rungs}</div>
      <div class="row" style="margin-top:10px"><button class="btn red" data-a="ladderFight">Fight #${save.ladder + 1}: ${esc(LADDER[save.ladder].n)}</button></div>
      <h3>Quick Duel</h3><div class="row">${['Easy', 'Normal', 'Hard', 'Legend'].map((d, i) => `<button class="btn dark" data-a="quick" data-v="${i}">${d}</button>`).join('')}</div>
      <h3>Online Duel</h3><div class="row"><button class="btn" data-a="online" data-v="duel">Play a friend online</button></div>
      <div class="row" style="margin-top:14px"><button class="btn dark sm" data-a="menu">← Back</button></div>`);
  }
  // ---------- online lobby ----------
  online(mode) {
    this.lobbyMode = mode;
    this.show(`<h2>${mode === 'duel' ? 'Online Duel' : 'Multiplayer Survival'}</h2>
      <div class="note">Host a room and send the code to your friends. It works on both PC and phone.</div>
      <div class="row" style="margin:16px 0"><button class="btn red" data-a="host">Create Room</button></div>
      <div class="row"><input type="text" id="codeIn" maxlength="5" placeholder="CODE"><button class="btn" data-a="joinRoom">Join</button></div>
      <div id="lobbyMsg" class="note"></div>
      <div class="row" style="margin-top:14px"><button class="btn dark sm" data-a="${mode === 'duel' ? 'duelMenu' : 'menu'}">← Back</button></div>`);
  }
  async connectThen(fn) {
    const msg = $('#lobbyMsg'); if (msg) msg.innerHTML = '<div class="spin"></div>Connecting to the arena server… (the first connection can take up to 40 seconds while the server wakes up)';
    try { await Net.connect(); fn(); }
    catch (e) { if (msg) msg.textContent = '⚠ ' + e.message; }
  }
  lobby() {
    const host = Net.isHost, mode = Net.mode;
    const max = mode === 'duel' ? 2 : 4;
    const list = Net.players.map(p => `<div><span>${p.id === Net.host ? '👑 ' : ''}${esc(p.name)}${p.id === Net.id ? ' (you)' : ''}</span><span>${WICON[p.look?.weapon] || ''} ${WEAPONS[p.look?.weapon]?.n || ''}</span></div>`).join('');
    const can = host && Net.players.length >= (mode === 'duel' ? 2 : 1);
    this.show(`<h2>${mode === 'duel' ? 'Online Duel' : 'Multiplayer Survival'}</h2>
      <div class="note">ROOM CODE</div><div class="big">${Net.room}</div>
      <div class="plist">${list}</div><div class="note">${Net.players.length}/${max} players · ${host ? (can ? 'Press start when everyone is in' : 'Waiting for players…') : 'Waiting for the host to start…'}</div>
      <div class="row" style="margin-top:12px">${host ? `<button class="btn red" data-a="startOnline" ${can ? '' : 'disabled'}>Start</button>` : ''}<button class="btn dark sm" data-a="leaveLobby">Leave</button></div>`);
  }
  // ---------- armory ----------
  armory(tab = this.armTab || 'w') {
    this.armTab = tab;
    const T = (k, n) => `<button class="btn ${tab === k ? '' : 'dark'}" data-a="armTab" data-v="${k}">${n}</button>`;
    let cards = '';
    if (tab === 'w') cards = WEAPON_KEYS.map(k => { const w = WEAPONS[k]; return this.itemCard('w', k, WICON[k], w.n, w.d, w.price, w.lvl, save.owned.w[k], save.weapon === k, [['DMG', w.dmg / 42], ['SPD', 0.36 / w.cd], ['REACH', w.reach / 3.2]]); }).join('');
    if (tab === 's') cards = SHIELD_KEYS.map(k => { const s = SHIELDS[k]; return this.itemCard('s', k, k === 'none' ? '✋' : '🛡️', s.n, s.d, s.price, s.lvl, save.owned.s[k], save.shield === k, [['BLOCK', s.block], ['PARRY', s.parry / 0.26], ['SPEED', s.speed]]); }).join('');
    if (tab === 'a') cards = ARMORS.map((a, i) => this.itemCard('a', i, ['👕', '🦺', '🥉', '⛓️', '👑'][i], a.n + ' Set', `+${a.hp} HP · −${Math.round(a.red * 100)}% damage`, a.price, a.lvl, save.owned.a[i], save.armor === i, [['ARMOR', a.red / 0.3], ['HP', a.hp / 100]])).join('');
    if (tab === 'o') cards = OUTFITS.map(o => this.cosCard('o', o.id, '🎭', o.n, save.outfits[o.id], save.outfit === o.id, o.tunic)).join('') + `<div class="card" style="cursor:default"><div class="t">Base colors</div><div class="row" style="margin-top:6px">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<span class="swatch ${save.tunic === i ? 'sel' : ''}" style="background:#${['b3261e', '1f5fb3', '2f8f3a', '7b2fa8', 'd07a12', '2b2b2b', 'e9e3d2', '0f8b8d'][i]}" data-a="tunic" data-v="${i}"></span>`).join('')}</div><div class="row" style="margin-top:6px">${[0, 1, 2, 3, 4, 5].map(i => `<span class="swatch ${save.skin === i ? 'sel' : ''}" style="background:#${['e8b88f', 'c98f5f', '8d5a3b', 'f3cfaa', 'a8704a', '6b4329'][i]}" data-a="skin" data-v="${i}"></span>`).join('')}</div></div>`;
    if (tab === 'k') cards = WSKINS.map(s => this.cosCard('k', s.id, '✨', s.n, save.wskins[s.id], save.wskin === s.id, s.c)).join('');
    this.show(`${this.profileBar()}<h2>Armory</h2><div class="tabs">${T('w', 'Weapons')}${T('s', 'Shields')}${T('a', 'Armor')}${T('o', 'Outfits')}${T('k', 'Weapon Skins')}</div>
      <div class="grid">${cards}</div>
      <div class="note">Outfits & weapon skins unlock in the Battle Pass.</div>
      <div class="row" style="margin-top:12px"><button class="btn dark sm" data-a="menu">← Back</button></div>`);
  }
  itemCard(cat, k, ic, n, d, price, lvl, owned, eq, stats) {
    const lock = save.level < lvl && !owned;
    const statHtml = stats.map(([a, v]) => `<div class="stat">${a}<i><b style="width:${Math.min(100, v * 100)}%"></b></i></div>`).join('');
    const btn = eq ? '<span class="chip">EQUIPPED</span>' : owned ? `<button class="btn sm" data-a="equip" data-v="${cat}:${k}">Equip</button>` : lock ? `<span class="chip">🔒 Level ${lvl}</span>` : `<button class="btn sm" data-a="buy" data-v="${cat}:${k}" ${save.gold < price ? 'disabled' : ''}>◉ ${price}</button>`;
    return `<div class="card ${eq ? 'sel' : ''} ${lock ? 'lock' : ''}"><div style="font-size:30px">${ic}</div><div class="t">${n}</div><div class="d">${d}</div>${statHtml}<div class="p" style="margin-top:8px">${btn}</div></div>`;
  }
  cosCard(cat, id, ic, n, owned, eq, color) {
    const sw = color != null ? `<span class="swatch" style="display:inline-block;background:#${color.toString(16).padStart(6, '0')};width:22px;height:22px;vertical-align:middle"></span>` : '';
    const btn = eq ? '<span class="chip">EQUIPPED</span>' : owned ? `<button class="btn sm" data-a="equip" data-v="${cat}:${id}">Equip</button>` : '<span class="chip">🔒 Battle Pass</span>';
    return `<div class="card ${eq ? 'sel' : ''} ${owned ? '' : 'lock'}"><div style="font-size:28px">${ic} ${sw}</div><div class="t">${n}</div><div class="p" style="margin-top:8px">${btn}</div></div>`;
  }
  // ---------- battle pass ----------
  passTier() { return Math.min(PASS.length, Math.floor(save.passXp / PASS_XP)); }
  passClaimable() { return this.passTier() > save.passClaimed; }
  pass() {
    const tier = this.passTier(), into = save.passXp % PASS_XP;
    const icon = r => r.kind === 'gold' ? '◉' : r.kind === 'gems' ? '◆' : r.kind === 'outfit' ? '🎭' : r.kind === 'wskin' ? '✨' : '🪶';
    const label = r => r.kind === 'gold' ? r.v + ' gold' : r.kind === 'gems' ? r.v + ' gems' : r.kind === 'outfit' ? OUTFITS.find(o => o.id === r.v).n : r.kind === 'wskin' ? WSKINS.find(o => o.id === r.v).n + ' skin' : 'Crest color';
    const tiers = PASS.map(r => { const got = r.tier <= save.passClaimed, can = !got && r.tier <= tier; return `<div class="tier ${got ? 'got' : can ? 'can' : 'lock'}" ${can ? 'data-a="claim"' : ''}><b>${r.tier}</b><span class="ic">${icon(r)}</span><span>${label(r)}</span>${got ? '✔' : can ? 'CLAIM' : ''}</div>`; }).join('');
    this.show(`${this.profileBar()}<h2>Battle Pass — Season of Sand</h2>
      <div class="row" style="gap:12px;margin-bottom:10px"><span class="chip">Tier ${tier}/${PASS.length}</span><div class="xpbar" style="flex:1;max-width:420px"><i style="width:${tier >= PASS.length ? 100 : into / PASS_XP * 100}%"></i></div><span class="chip">${tier >= PASS.length ? 'MAX' : into + '/' + PASS_XP + ' XP'}</span></div>
      <div class="pass">${tiers}</div><div class="note">Earn pass XP from kills, waves survived and duel wins.</div>
      <div class="row" style="margin-top:12px">${this.passClaimable() ? '<button class="btn red" data-a="claim">Claim all</button>' : ''}<button class="btn dark sm" data-a="menu">← Back</button></div>`);
  }
  claimPass() {
    const tier = this.passTier(); const got = [];
    while (save.passClaimed < tier) {
      const r = PASS[save.passClaimed]; save.passClaimed++;
      if (r.kind === 'gold') save.gold += r.v; if (r.kind === 'gems') save.gems += r.v;
      if (r.kind === 'outfit') save.outfits[r.v] = 1; if (r.kind === 'wskin') save.wskins[r.v] = 1;
      if (r.kind === 'crest') { save.crests[r.v] = 1; }
      got.push(r);
    }
    persist(); Snd.play('level'); this.pass();
  }
  // ---------- settings ----------
  settings() {
    const S = save.settings;
    const rng = (k, min, max, step, label) => `<div class="toggle"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${S[k]}" data-set="${k}"></div>`;
    this.show(`<h2>Settings</h2>
      <div class="toggle"><span>Name</span><input type="text" id="nameIn" maxlength="14" value="${esc(save.name)}" style="width:200px;letter-spacing:0"></div>
      ${rng('sens', 0.3, 2.5, 0.05, 'Look sensitivity')}${rng('fov', 60, 95, 1, 'Field of view')}${rng('sfx', 0, 1, 0.05, 'Sound effects')}${rng('music', 0, 1, 0.05, 'Music')}
      <div class="toggle"><span>Graphics quality</span><div class="row">${['Low', 'Medium', 'High'].map((n, i) => `<button class="btn sm ${S.quality === i ? '' : 'dark'}" data-a="quality" data-v="${i}">${n}</button>`).join('')}</div></div>
      <div class="toggle"><span>Camera shake</span><button class="btn sm ${S.shake ? '' : 'dark'}" data-a="tog" data-v="shake">${S.shake ? 'ON' : 'OFF'}</button></div>
      <div class="toggle"><span>Blood effects</span><button class="btn sm ${S.blood ? '' : 'dark'}" data-a="tog" data-v="blood">${S.blood ? 'ON' : 'OFF'}</button></div>
      <div class="toggle"><span>Auto-aim (melee)</span><button class="btn sm ${S.autoAim ? '' : 'dark'}" data-a="tog" data-v="autoAim">${S.autoAim ? 'ON' : 'OFF'}</button></div>
      <div class="toggle"><span>Tutorial</span><button class="btn sm dark" data-a="replayTut">Replay with Doctore Brann</button></div>
      <div class="toggle"><span>Invert look</span><button class="btn sm ${S.invert ? '' : 'dark'}" data-a="tog" data-v="invert">${S.invert ? 'ON' : 'OFF'}</button></div>
      <div class="note">${isTouch ? 'Left side: move · Right side: drag to look · Hold ⚔ to charge a heavy attack' : 'WASD move · Mouse look · LMB attack (hold = heavy) · RMB block (tap right as they hit = PARRY) · F kick · Q lightning · Space jump · C dash · Shift sprint · E pick up/revive · R potion'}</div>
      <div class="row" style="margin-top:12px"><button class="btn dark sm" data-a="${this.g.running ? 'pause' : 'menu'}">← Back</button></div>`);
    this.el.querySelectorAll('[data-set]').forEach(r => r.addEventListener('input', () => { S[r.dataset.set] = +r.value; persist(); Snd.setVol(); }));
    const ni = $('#nameIn'); ni.addEventListener('change', () => { save.name = ni.value.trim().slice(0, 14) || save.name; persist(); });
  }
  // ---------- pause ----------
  pause(fromLock) {
    if (!this.g.running) return;
    if (!this.el.classList.contains('off') && !fromLock) { this.resume(); return; }
    this.g.paused = !this.g.online; In.enabled = false; In.attack = In.block = false;
    this.show(`<h2>${this.g.online ? 'Menu' : 'Paused'}</h2><div class="row" style="flex-direction:column">
      <button class="btn" data-a="resume" style="min-width:220px">Resume</button>
      <button class="btn dark" data-a="settings" style="min-width:220px">Settings</button>
      <button class="btn red" data-a="quitMatch" style="min-width:220px">${this.g.mode === 'survival' ? 'End run' : 'Forfeit'}</button></div>
      ${isTouch ? '' : '<div class="note">Click the game to capture the mouse</div>'}`);
  }
  resume() { this.hide(); this.g.paused = false; In.enabled = true; if (!isTouch) $('#c').requestPointerLock?.(); }
  // ---------- shop ----------
  openShop(wave) {
    this.shopWave = wave; this.reroll = 15 + wave * 2; this.offers = this.rollOffers(wave);
    In.enabled = false; In.attack = In.block = false; document.exitPointerLock?.();
    this.renderShop();
  }
  closeShop() { if (this.shopOpen) { this.shopOpen = false; this.hide(); if (this.g.running) { In.enabled = true; if (!isTouch) $('#c').requestPointerLock?.(); } } }
  rollOffers(wave) {
    const p = this.g.p, out = [];
    const tierW = { gladius: 1, spatha: 2, axe: 2, mace: 2, spear: 2, hammer: 3, sunblade: 4 };
    const pool = [];
    for (const k of Object.keys(tierW)) if (k !== p.weapon && (tierW[k] <= 1 + Math.floor(wave / 3))) pool.push({ type: 'w', k, rar: tierW[k], price: 35 + tierW[k] * 45 + wave * 3, ic: WICON[k], t: WEAPONS[k].n, d: WEAPONS[k].d });
    for (const k of ['wood', 'bronze', 'tower']) if (k !== p.shield) { const r = { wood: 1, bronze: 2, tower: 3 }[k]; if (r <= 1 + Math.floor(wave / 4)) pool.push({ type: 's', k, rar: r, price: 30 + r * 40, ic: '🛡️', t: SHIELDS[k].n, d: SHIELDS[k].d }); }
    if ((p.runArmor || 0) < 4) { const n = (p.runArmor || 0) + 1; pool.push({ type: 'a', k: n, rar: n, price: 50 + n * 55, ic: '🦺', t: ARMORS[n].n + ' Armor', d: `+${ARMORS[n].hp} max HP, −${Math.round(ARMORS[n].red * 100)}% damage` }); }
    pool.push({ type: 'p', rar: 1, price: 25, ic: '🧪', t: 'Health Potion', d: 'Heals 50 HP. Use with R / 🧪' });
    pool.push({ type: 'b', k: 'hp', rar: 2, price: 45, ic: '❤️', t: 'Lion Heart', d: '+15 max HP for this run' });
    pool.push({ type: 'b', k: 'dmg', rar: 3, price: 60, ic: '💪', t: 'Bull Strength', d: '+10% damage for this run' });
    pool.push({ type: 'b', k: 'heal', rar: 1, price: 30, ic: '✚', t: 'Medicus', d: 'Fully restore your HP' });
    pool.push({ type: 'b', k: 'mana', rar: 2, price: 40, ic: '🔮', t: 'Storm Flask', d: '+20 max mana for this run' });
    while (out.length < 4 && pool.length) out.push(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
    return out;
  }
  renderShop() {
    this.shopOpen = true; const p = this.g.p;
    const cards = this.offers.map((o, i) => `<div class="offer rar${o.rar} ${o.sold ? 'sold' : ''}"><div class="ic">${o.ic}</div><div class="t">${o.t}</div><div class="d">${o.d}</div><button class="btn sm" data-a="shopBuy" data-v="${i}" ${p.coins < o.price ? 'disabled' : ''}>◉ ${o.price}</button></div>`).join('');
    this.show(`<h2>Wave ${this.shopWave} cleared — Merchant</h2>
      <div class="row" style="margin-bottom:10px"><span class="chip gold">◉ ${p.coins} coins</span><span class="chip">❤ ${Math.round(p.hp)}/${p.maxHp}</span><span class="chip">🧪 ${p.potions}</span><span class="chip">${WICON[p.weapon]} ${WEAPONS[p.weapon].n}</span></div>
      <div class="shop">${cards}</div>
      <div class="row" style="margin-top:12px"><button class="btn dark" data-a="reroll" ${p.coins < this.reroll ? 'disabled' : ''}>↻ Reroll ◉ ${this.reroll}</button><button class="btn red" data-a="shopDone">${this.g.online ? 'Ready' : 'Next wave ▶'}</button></div>
      ${this.g.online ? '<div class="note">Next wave starts automatically in 25 seconds</div>' : ''}`);
  }
  shopBuy(i) {
    const o = this.offers[i], p = this.g.p; if (!o || o.sold || p.coins < o.price) return;
    p.coins -= o.price; o.sold = true; Snd.play('buy');
    if (o.type === 'w') p.weapon = o.k; if (o.type === 's') p.shield = o.k; if (o.type === 'a') p.runArmor = o.k;
    if (o.type === 'p') p.potions++;
    if (o.type === 'b') { if (o.k === 'hp') p.bonusHp += 15; if (o.k === 'dmg') p.bonusDmg += 0.1; if (o.k === 'heal') p.hp = p.maxHp; if (o.k === 'mana') { p.maxMana += 20; p.mana = p.maxMana; } }
    const before = p.maxHp; this.g.applyLoadout(); if (p.maxHp > before) p.hp += p.maxHp - before;
    this.renderShop();
  }
  // ---------- results / rewards ----------
  results(res, opts) {
    this.inGame(false); document.exitPointerLock?.();
    let xp = 0, gold = 0, pxp = 0, title = '', sub = '';
    if (res.mode === 'survival') {
      const w = res.waves || 0; xp = res.kills * 12 + w * 45; if (this.g.night) gold = 0; gold = w * 15 + res.kills * 3 + Math.floor((this.g.p.coins || 0) * 0.5); pxp = res.kills * 8 + w * 35;
      title = res.stageClear ? '🏆 STAGE CLEARED!' : 'Survived ' + w + ' wave' + (w === 1 ? '' : 's');
      if (res.stageClear) { const id = this.g.arenaId + (this.g.night ? 'N' : ''); save.stages[id] = (save.stages[id] || 0) + 1; xp += 300; gold += 250; sub = 'Stage chest ready in Gifts! Next arena unlocked.'; }
      const key = this.g.online ? 'bestWaveMP' : 'bestWave'; if (w > save[key]) { save[key] = w; sub = '🏆 New best!'; }
    } else {
      const won = res.won; xp = won ? 160 : 50; pxp = won ? 140 : 45; title = won ? 'VICTORY' : 'DEFEAT';
      if (opts.ladder != null) {
        gold = won ? 80 + opts.ladder * 45 + save.prestige * 60 : 15;
        if (won) { save.ladder++; sub = save.ladder >= LADDER.length ? '👑 You are the Grand Champion! The ladder resets harder.' : 'Next: ' + LADDER[save.ladder].n; if (save.ladder >= LADDER.length) { save.ladder = 0; save.prestige++; save.gems += 20; } }
      } else if (opts.online) gold = won ? 90 : 25; else gold = won ? [30, 60, 110, 180][opts.diff || 0] : 10;
      if (won) save.wins++;
    }
    if (res.disconnected) sub = 'Connection ended. ' + sub;
    save.kills += res.kills || 0; save.gold += gold; save.passXp += pxp;
    const levels = this.addXp(xp);
    persist();
    this.show(`<h2 style="font-size:clamp(34px,6vw,56px)">${title}</h2><div class="note" style="font-size:15px">${sub}</div>
      <div class="rew"><div><span class="ic">⚔</span>${res.kills || 0} kills</div><div><span class="ic">◉</span>+${gold} gold</div><div><span class="ic">⭐</span>+${xp} XP</div><div><span class="ic">🎖</span>+${pxp} pass XP</div></div>
      <div class="row"><button class="btn" data-a="${levels.length ? 'levelUps' : 'menu'}">Continue</button>${res.mode === 'survival' && !opts.online ? '<button class="btn red" data-a="solo">Play again</button>' : ''}</div>`);
    this.pendingLevels = levels;
    Snd.play(res.won || res.waves > 0 ? 'cheer' : 'die');
  }
  addXp(xp) {
    save.xp += xp; const ups = [];
    while (save.xp >= xpForLevel(save.level)) { save.xp -= xpForLevel(save.level); save.level++; const r = LEVEL_REWARDS[save.level] || { gold: 50 + save.level * 20 }; save.gold += r.gold; if (r.item) { const [c, k] = r.item; save.owned[c][k] = 1; } ups.push({ lvl: save.level, r }); }
    return ups;
  }
  levelUps() {
    const u = this.pendingLevels.shift(); if (!u) return this.menu();
    const it = u.r.item; let itemHtml = '';
    if (it) { const [c, k] = it; itemHtml = `<div><span class="ic">${c === 'w' ? WICON[k] : c === 's' ? '🛡️' : '🦺'}</span>${c === 'w' ? WEAPONS[k].n : c === 's' ? SHIELDS[k].n : ARMORS[k].n + ' Set'}</div>`; }
    this.show(`<div class="lvlup"><div class="title" style="font-size:clamp(34px,6vw,64px)">LEVEL UP!</div>
      <div class="emblem"><div class="rays"></div><div class="sun">${u.lvl}</div></div>
      <h3>Rewards</h3><div class="rew"><div><span class="ic">◉</span>${u.r.gold} gold</div>${itemHtml}</div>
      <button class="btn" data-a="levelUps">Tap to continue</button></div>`);
    Snd.play('level');
  }
  // ================= actions =================
  act(a, v, el) {
    const g = this.g;
    switch (a) {
      case 'menu': this.menu(); break;
      case 'duelMenu': this.duelMenu(); break;
      case 'mpMenu': this.online('survival'); break;
      case 'solo': this.begin({ mode: 'survival' }); break;
      case 'ladderFight': this.begin({ mode: 'duel', ladder: save.ladder }); break;
      case 'quick': this.begin({ mode: 'duel', diff: +v }); break;
      case 'online': this.online(v); break;
      case 'host': this.connectThen(() => { Net.on('room', () => this.lobby()); Net.on('err', m => { const el = $('#lobbyMsg'); if (el) el.textContent = '⚠ ' + m.m; }); Net.on('start', m => this.begin({ mode: Net.mode, online: true })); Net.create(this.lobbyMode, save.name, g.look()); }); break;
      case 'joinRoom': { const code = ($('#codeIn').value || '').trim(); if (code.length < 4) { $('#lobbyMsg').textContent = 'Enter the 5-letter room code'; break; } this.connectThen(() => { Net.on('room', () => this.lobby()); Net.on('err', m => { const el = $('#lobbyMsg'); if (el) el.textContent = '⚠ ' + m.m; }); Net.on('start', m => this.begin({ mode: Net.mode, online: true })); Net.join(code, save.name, g.look()); }); break; }
      case 'startOnline': Net.start(); break;
      case 'leaveLobby': Net.leave(); this.menu(); break;
      case 'armory': this.armory('w'); break;
      case 'armTab': this.armory(v); break;
      case 'buy': { const [c, k] = v.split(':'); const price = c === 'w' ? WEAPONS[k].price : c === 's' ? SHIELDS[k].price : ARMORS[+k].price; if (save.gold >= price) { save.gold -= price; save.owned[c][k] = 1; this.equip(c, k); Snd.play('buy'); } this.armory(); break; }
      case 'equip': { const [c, k] = v.split(':'); this.equip(c, k); this.armory(); break; }
      case 'tunic': save.tunic = +v; save.outfit = 'default'; persist(); g.buildPreview(); this.armory(); break;
      case 'skin': save.skin = +v; persist(); g.buildPreview(); this.armory(); break;
      case 'pass': this.pass(); break;
      case 'claim': this.claimPass(); break;
      case 'settings': this.settings(); break;
      case 'quality': save.settings.quality = +v; persist(); location.reload(); break;
      case 'tog': save.settings[v] = save.settings[v] ? 0 : 1; persist(); this.settings(); break;
      case 'pause': this.pause(true); break;
      case 'resume': this.resume(); break;
      case 'quitMatch': if (g.mode === 'survival') { g.finish({ mode: 'survival', wave: g.wave }); } else { g.finish({ mode: 'duel', won: false }); } if (g.online) Net.leave(); g.online = false; break;
      case 'shopBuy': this.shopBuy(+v); break;
      case 'reroll': if (g.p.coins >= this.reroll) { g.p.coins -= this.reroll; this.reroll += 10; this.offers = this.rollOffers(this.shopWave); Snd.play('coin'); this.renderShop(); } break;
      case 'shopDone': g.shopDone(); if (!g.online) this.closeShop(); else { el.disabled = true; el.textContent = 'Waiting…'; } break;
      case 'levelUps': this.levelUps(); break;
      case 'arenas': this.arenas(v === undefined ? this._night : v === '1'); break;
      case 'pickArena': this.pickArena(+v); break;
      case 'go': this.begin({ mode: 'survival', arena: ARENAS[this._arena].id, night: !!this._night, stage: v === 'stage' }); break;
      case 'inventory': this.inventory(); break;
      case 'forge': this.inventory(this._inv?.sel, true); break;
      case 'invSel': this.inventory(v, this._inv?.forge); break;
      case 'invSort': this._sort = v; this.inventory(this._inv?.sel, this._inv?.forge); break;
      case 'invEquip': { const it = itemById(v); if (it) { save.eq[it.slot] = it.id; if (it.slot === 'weapon' && WEAPONS[it.kind].twoHand) {} persist(); g.buildPreview(); Snd.play('buy'); } this.inventory(v, this._inv?.forge); break; }
      case 'invSell': { const it = itemById(v); if (it && save.eq[it.slot] !== it.id) { save.gold += 20 + it.r * 40 + it.lvl * 10; save.inv = save.inv.filter(x => x !== it); persist(); Snd.play('coin'); } this.inventory(null, this._inv?.forge); break; }
      case 'forgeUp': { const it = itemById(v); if (it && it.lvl < MAX_LVL[it.r] && save.gold >= upgradeCost(it)) { save.gold -= upgradeCost(it); it.lvl++; persist(); Snd.play('level'); g.buildPreview(); } this.inventory(v, true); break; }
      case 'chests': this.chests(); break;
      case 'openChest': this.openChest(v); break;
      case 'gifts': this.gifts(v); break;
      case 'claimDaily': if (save.daily.last !== dayKey()) { const yest = save.daily.last; save.daily.streak = (yest && dayKey() - yest <= 1 ? save.daily.streak : 0) + 1; save.daily.last = dayKey(); this.claim(DAILY[(save.daily.streak - 1) % 7]); } this.gifts('daily'); break;
      case 'claimTime': { const r = PLAYTIME[save.play.claimed]; if (r && save.play.secs / 60 >= r.min) { save.play.claimed++; this.claim(r.min === 10 ? Object.assign({ keys: 1 }, r) : r); } this.gifts('time'); break; }
      case 'claimStage': { save.stageClaim = save.stageClaim || {}; if (save.stages[v] && !save.stageClaim[v]) { save.stageClaim[v] = 1; this.claim(Object.assign({}, STAGE_REWARDS, v.endsWith('N') ? { gems: 20, item: 3 } : {})); } this.gifts('stage'); break; }
      case 'talents': this.talents(); break;
      case 'talentUp': if (talentPointsTotal() > talentPointsSpent() && TL(v) < 10) { save.talents[v] = TL(v) + 1; persist(); Snd.play('buy'); } this.talents(); break;
      case 'talentReset': if (save.gold >= 200 && talentPointsSpent()) { save.gold -= 200; save.talents = {}; persist(); } this.talents(); break;
      case 'skillTake': if (g.p.skills.length < 2) { g.learnSkill(v); this.skillDone(); } else this.renderSkillPick(v); break;
      case 'skillReplace': g.learnSkill(this._skillChosen, +v); this.skillDone(); break;
      case 'skillSkip': this.skillDone(); break;
      case 'replayTut': save.tutorial = 0; save.tips = {}; persist(); this.menu(); break;
    }
  }
  skillDone() { if (this.shopOpen) this.renderShop(); else this.hide(); }
  equip(c, k) {
    if (c === 'w') save.weapon = k; if (c === 's') save.shield = k; if (c === 'a') save.armor = +k;
    if (c === 'o') save.outfit = k; if (c === 'k') save.wskin = k;
    persist(); this.g.buildPreview();
  }
  begin(opts) {
    Snd.init();
    this.hide(); this.inGame(true);
    this.g.start(opts);
    In.enabled = true; In.clearPressed();
    if (!isTouch) $('#c').requestPointerLock?.();
    if (opts.tutorial) setTimeout(() => this.combatTutorial(), 2600);
    this.renderSkillHud();
  }
  inGame(on) {
    $('#hud').classList.toggle('off', !on); $('#touch').classList.toggle('off', !on || !isTouch);
    $('#pauseBtn').style.display = on ? 'block' : 'none';
    if (!on) { this.octx.clearRect(0, 0, this.ov.width, this.ov.height); }
  }
  renderSkillHud() {
    const el = $('#skhud'); if (!el) return; const sk = this.g.p.skills || [];
    el.innerHTML = [0, 1].map(i => sk[i] ? `<div class="sk" id="skh${i}">${SKILLS[sk[i].id].ic}<i></i><small>${isTouch ? '' : i + 1}</small></div>` : '').join('');
    for (const i of [0, 1]) { const b = $('#tbSk' + (i + 1)); if (b) { b.style.display = sk[i] && isTouch ? 'flex' : 'none'; if (sk[i]) b.firstChild.textContent = SKILLS[sk[i].id].ic; } }
    this._skN = sk.map(s => s.id).join();
  }
  // ================= HUD =================
  banner(t, s) { $('#bT').textContent = t; $('#bS').textContent = s || ''; const b = $('#banner'); b.classList.add('on'); clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('on'), 2300); }
  toast(t) { const d = document.createElement('div'); d.textContent = t; $('#toasts').appendChild(d); setTimeout(() => d.remove(), 2600); }
  kill(name, coins) { const d = document.createElement('div'); d.innerHTML = `☠ ${esc(name)} <span class="gold">+${coins}◉</span>`; $('#feed').appendChild(d); setTimeout(() => d.remove(), 3000); Snd.play('coin'); }
  hitMarker() { const h = $('#hitm'); h.style.opacity = 1; clearTimeout(this._hm); this._hm = setTimeout(() => h.style.opacity = 0, 120); }
  damageFlash() { const v = $('#vig'); v.style.transition = 'none'; v.style.opacity = 1; requestAnimationFrame(() => { v.style.transition = 'opacity .6s'; v.style.opacity = this.g.p.hp / this.g.p.maxHp < 0.3 ? 0.5 : 0; }); }
  dmgNum(pos, h, n, crit, heavy) { this.nums.push({ x: pos.x + (Math.random() - .5) * 0.4, y: h + 0.1, z: pos.z + (Math.random() - .5) * 0.4, n, crit, heavy, t: 0 }); }
  popText(pos, text, color) { this.pops.push({ x: pos.x, y: 2.3, z: pos.z, text, color, t: 0 }); }
  hud(dt) {
    const g = this.g, p = g.p; if (!g.running) return;
    const W = this.ov.width, H = this.ov.height, c = this.octx, dpr = this.dpr;
    $('#hpF').style.width = (p.hp / p.maxHp * 100) + '%'; $('#hpL').style.width = (p.hp / p.maxHp * 100) + '%';
    $('#hpT').textContent = Math.ceil(p.hp) + ' / ' + p.maxHp;
    $('#stF').style.width = p.st + '%'; $('#mpF').style.width = (p.mana / p.maxMana * 100) + '%'; $('#mpT').textContent = 'MANA ' + Math.floor(p.mana);
    $('#potT').textContent = '🧪 ' + p.potions; $('#coinT').textContent = '◉ ' + p.coins; $('#killT').textContent = '⚔ ' + p.kills;
    $('#coinT').style.display = g.mode === 'survival' ? '' : 'none'; $('#potT').style.display = g.mode === 'survival' ? '' : 'none';
    if (g.mode === 'survival') {
      $('#badge').style.display = ''; $('#wbar').style.display = ''; $('#pips').innerHTML = '';
      $('#waveN').textContent = g.wave || 1; const tot = g.waveTotal || 1; $('#wbarF').style.width = (g.waveKilled / tot * 100) + '%'; $('#wbarT').textContent = g.phase === 'shop' ? 'SHOP' : `WAVE ${g.wave} · ${g.waveKilled}/${g.waveTotal}`;
    } else {
      $('#badge').style.display = ''; $('#waveN').textContent = g.round || 1; $('#wbar').style.display = 'none';
      const w = g.wins || [0, 0]; $('#pips').innerHTML = `<i class="${w[0] > 0 ? 'w' : ''}"></i><i class="${w[0] > 1 ? 'w' : ''}"></i>&nbsp;&nbsp;<i class="${w[1] > 0 ? 'l' : ''}"></i><i class="${w[1] > 1 ? 'l' : ''}"></i>`;
    }
    if ((p.skills || []).map(s => s.id).join() !== this._skN) this.renderSkillHud();
    (p.skills || []).forEach((sk, i) => { const k = sk.cd / SKILLS[sk.id].cd; const e = $('#skh' + i + ' i'); if (e) e.style.height = (k * 100) + '%'; const b = $('#tbSk' + (i + 1)); if (b) b.classList.toggle('cd', k > 0); });
    $('#charge').style.opacity = p.state === 'wind' && p.charge > 0.05 ? 1 : 0; $('#chargeF').style.width = (p.charge * 100) + '%';
    // prompt
    let pr = '';
    if (g.held) pr = (isTouch ? 'Tap ⚔ or THROW' : 'Click or press T') + ' to throw it!';
    else if (g.nearWeapon) pr = (isTouch ? 'Tap USE' : 'Press E') + ' to take ' + WEAPONS[g.nearWeapon.kind.slice(2)].n;
    else if (g.nearProp) pr = (isTouch ? 'Tap USE' : 'Press E') + (g.nearProp.weapon ? ' to take back your ' + WEAPONS[g.nearProp.weapon].n : ' to pick up the ' + g.nearProp.kind);
    else if (g.reviveTarget) pr = (isTouch ? 'Hold USE' : 'Hold E') + ' to revive ' + g.reviveTarget.name + (p.reviveT > 0 ? ' ' + Math.round(p.reviveT / 2.5 * 100) + '%' : '');
    else if (p.downed) pr = 'You are down — wait for a teammate';
    const pe = $('#prompt'); pe.style.display = pr ? 'block' : 'none'; pe.textContent = pr;
    $('#tbUse').style.display = (g.nearWeapon || g.reviveTarget || g.nearProp) && isTouch && !g.held ? 'flex' : 'none';
    $('#tbSpell').classList.toggle('cd', p.mana < 30 || p.spellCD > 0); $('#tbKick').classList.toggle('cd', p.kickCD > 0); $('#tbDash').classList.toggle('cd', p.dashCD > 0);
    // overlay: bars/names/numbers
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const cw = W / dpr, ch = H / dpr;
    const v = this._v || (this._v = new THREE.Vector3());
    const proj = (x, y, z) => { v.set(x, y, z).project(g.cam); if (v.z > 1) return null; return [(v.x + 1) / 2 * cw, (1 - v.y) / 2 * ch, v.z]; };
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (const e of g.enemies.values()) {
      if (e.state === 'dead') continue;
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z); if (d > 30) continue;
      const s = proj(e.pos.x, 1.98 * e.def.sc + 0.18, e.pos.z); if (!s) continue;
      const k = Math.max(0.55, Math.min(1.1, 9 / (d + 3))); const bw = (e.def.boss ? 120 : 64) * k, bh = (e.def.boss ? 9 : 6) * k;
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(s[0] - bw / 2 - 1, s[1] - 1, bw + 2, bh + 2);
      c.fillStyle = e.def.boss ? '#ffb020' : '#e33'; c.fillRect(s[0] - bw / 2, s[1], bw * Math.max(0, e.hp / e.maxHp), bh);
      c.font = `800 ${Math.round(11 * k)}px sans-serif`; c.fillStyle = e.def.boss ? '#ffd56a' : '#fff'; c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 3;
      const lbl = (e.duel || e.def.boss || d < 9) ? `${e.name} · ${e.lvl}` : '' + e.lvl; c.strokeText(lbl, s[0], s[1] - 4); c.fillText(lbl, s[0], s[1] - 4);
      if (e.state === 'wind' || e.state === 'slam' || e.state === 'throw' || (e.state === 'charge' && e.t < 0.5)) { c.font = `900 ${Math.round(22 * k)}px sans-serif`; c.fillStyle = e.state === 'slam' || e.state === 'charge' ? '#ff4020' : '#ffb020'; c.strokeText('!', s[0], s[1] - 18 * k); c.fillText('!', s[0], s[1] - 18 * k); }
      if (e.state === 'stun') { c.font = `${Math.round(14 * k)}px sans-serif`; c.fillText('💫', s[0], s[1] - 16 * k); }
      // offscreen/behind attacker indicator
    }
    for (const e of g.enemies.values()) {
      if (e.state !== 'wind' && e.state !== 'slam' && e.state !== 'charge') continue;
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z); if (d > 6) continue;
      const ang = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z) - Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw));
      const a2 = Math.atan2(Math.sin(ang), Math.cos(ang)); if (Math.abs(a2) < 0.7) continue;
      c.save(); c.translate(cw / 2, ch / 2); c.rotate(-a2); c.fillStyle = 'rgba(255,60,30,.85)'; c.beginPath(); c.moveTo(0, -ch * 0.28 - 16); c.lineTo(12, -ch * 0.28); c.lineTo(-12, -ch * 0.28); c.fill(); c.restore();
    }
    for (const r of g.remotes.values()) {
      const s = proj(r.pos.x, 2.15, r.pos.z); if (!s) continue;
      c.font = '800 12px sans-serif'; c.fillStyle = g.mode === 'duel' ? '#ff8a7a' : '#8ad8ff'; c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 3;
      c.strokeText(r.name + (r.downed ? ' (DOWN)' : ''), s[0], s[1] - 6); c.fillText(r.name + (r.downed ? ' (DOWN)' : ''), s[0], s[1] - 6);
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(s[0] - 30, s[1], 60, 5); c.fillStyle = g.mode === 'duel' ? '#e33' : '#3ddc6a'; c.fillRect(s[0] - 30, s[1], 60 * Math.max(0, r.hp / (r.mhp || 100)), 5);
    }
    this.nums = this.nums.filter(n => (n.t += dt) < 1.0);
    for (const n of this.nums) {
      const s = proj(n.x, n.y + n.t * 0.9, n.z); if (!s) continue;
      const sz = (n.crit ? 28 : n.heavy ? 26 : 20) * (1 + Math.max(0, 0.25 - n.t) * 2);
      c.globalAlpha = Math.min(1, (1 - n.t) * 3); c.font = `900 ${sz}px Impact, "Arial Black", sans-serif`; c.lineWidth = 4; c.strokeStyle = '#2a0d02';
      c.fillStyle = n.crit ? '#ffd56a' : n.heavy ? '#ff8a3d' : '#fff'; c.strokeText(n.n, s[0], s[1]); c.fillText(n.n, s[0], s[1]);
    }
    this.pops = this.pops.filter(n => (n.t += dt) < 1.1);
    for (const n of this.pops) {
      const s = proj(n.x, n.y + n.t * 0.5, n.z); if (!s) continue;
      c.globalAlpha = Math.min(1, (1.1 - n.t) * 3); c.font = '900 18px Impact, "Arial Black", sans-serif'; c.lineWidth = 4; c.strokeStyle = '#1a0a02'; c.fillStyle = n.color;
      c.strokeText(n.text, s[0], s[1]); c.fillText(n.text, s[0], s[1]);
    }
    c.globalAlpha = 1;
  }
  resize(w, h, dpr) { this.dpr = dpr; this.ov.width = w * dpr; this.ov.height = h * dpr; this.layoutTouch(w, h); }
  // touch controls: clean arc around the attack button, scaled to the screen
  layoutTouch(w, h) {
    const k = Math.max(0.66, Math.min(1.15, Math.min(h / 430, w / 760)));
    const cx = w - 82 * k - 12, cy = h - 82 * k - 8;
    const place = (id, ang, rad, size) => { const el = $(id); if (!el) return; const a = ang * Math.PI / 180; const x = cx + Math.cos(a) * rad * k, y = cy - Math.sin(a) * rad * k, sz = size * k; Object.assign(el.style, { left: (x - sz / 2) + 'px', top: (y - sz / 2) + 'px', right: 'auto', bottom: 'auto', width: sz + 'px', height: sz + 'px', margin: 0 }); };
    place('#tbAtk', 0, 0, 108);
    place('#tbBlk', 180, 108, 76);
    place('#tbKick', 135, 108, 62);
    place('#tbJump', 90, 108, 62);
    place('#tbSk1', 180, 192, 64);
    place('#tbSk2', 154, 192, 64);
    place('#tbSpell', 128, 192, 60);
    place('#tbThrow', 102, 192, 56);
    place('#tbDash', 76, 192, 56);
    const pot = $('#tbPot'); if (pot) Object.assign(pot.style, { left: 'auto', top: (70 * k) + 'px', right: '16px', bottom: 'auto', width: 48 * k + 'px', height: 48 * k + 'px' });
    const use = $('#tbUse'); if (use) Object.assign(use.style, { left: '50%', top: 'auto', bottom: (h * 0.26) + 'px', marginLeft: '-50px', width: '100px', height: '52px' });
    document.querySelectorAll('.tb').forEach(el => el.style.fontSize = Math.round((el.id === 'tbAtk' ? 34 : el.id === 'tbBlk' ? 26 : 12) * k) + 'px');
    const sz = $('#stickZone'); if (sz) Object.assign(sz.style, { width: Math.min(w * 0.45, w - 380 * k) + 'px', height: '70%' });
    const lz = $('#lookZone'); if (lz) Object.assign(lz.style, { width: '55%' });
  }
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
