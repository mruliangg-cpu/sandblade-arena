// Lobby, inventory, forge, shop chests, gifts, talents, arena select, skills, guide/tutorial
import { save, persist, WEAPONS, LADDER, xpForLevel, VERSION } from './data.js';
import { RARITY, SLOTS, itemName, itemStats, upgradeCost, MAX_LVL, TALENTS, talentPointsTotal, talentPointsSpent, T, ARENAS, arenaUnlocked, DAILY, PLAYTIME, STAGE_REWARDS, dayKey, grantReward, itemById, randomItem, gearStats, ensureMeta } from './meta.js';
import { SKILLS } from './game.js';
import { Snd } from './fx.js';
import { In, isTouch } from './input.js';
import { Net } from './net.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n >= 10000 ? (n / 1000).toFixed(1) + 'k' : '' + n;
const $ = s => document.querySelector(s);

// Doctore Brann — original guide portrait (SVG)
export const BRANN = `<svg viewBox="0 0 120 140" class="brann"><defs><radialGradient id="bg1" cx=".5" cy=".4"><stop offset="0" stop-color="#ffcf7a"/><stop offset="1" stop-color="#7a2a10"/></radialGradient></defs>
<circle cx="60" cy="62" r="58" fill="url(#bg1)" opacity=".55"/>
<path d="M8 140 Q14 96 60 92 Q106 96 112 140Z" fill="#8e1b1b"/><path d="M30 140 Q34 104 60 100 Q86 104 90 140Z" fill="#5a3519"/>
<path d="M44 96 L60 112 L76 96" fill="none" stroke="#d0903f" stroke-width="5"/><circle cx="60" cy="112" r="5" fill="#f2c14e"/>
<ellipse cx="60" cy="60" rx="27" ry="32" fill="#c98f5f"/><ellipse cx="33" cy="60" rx="5" ry="8" fill="#b97f50"/><ellipse cx="87" cy="60" rx="5" ry="8" fill="#b97f50"/>
<path d="M33 52 Q36 26 60 24 Q84 26 87 52 Q80 38 60 37 Q40 38 33 52Z" fill="#9a9a9a"/>
<path d="M36 70 Q38 98 60 100 Q82 98 84 70 Q76 82 60 80 Q44 82 36 70Z" fill="#b9b9b9"/>
<path d="M46 76 Q60 72 74 76 Q60 84 46 76Z" fill="#8a8a8a"/><path d="M52 86 Q60 89 68 86" stroke="#6b3a2a" stroke-width="2" fill="none"/>
<path d="M40 51 L54 54" stroke="#6a6a6a" stroke-width="4" stroke-linecap="round"/><path d="M66 54 L80 51" stroke="#6a6a6a" stroke-width="4" stroke-linecap="round"/>
<circle cx="48" cy="60" r="3.2" fill="#2a1a10"/><circle cx="72" cy="60" r="3.2" fill="#2a1a10"/>
<path d="M69 46 L77 72" stroke="#8a4a3a" stroke-width="2.5" stroke-linecap="round"/>
<path d="M60 60 Q57 70 60 72 Q63 70 60 60" fill="#b07a4a"/></svg>`;

export function installLobby(UI) {
  const P = UI.prototype;
  P.topBar = function (back) {
    const need = xpForLevel(save.level);
    return `<div class="tbar">${back ? `<button class="btn dark sm" data-a="${back}">← Back</button>` : `<span class="chip">👤 ${esc(save.name)}</span>`}
      <div class="lvlb"><b>${save.level}</b><i style="width:${Math.min(100, save.xp / need * 100)}%"></i></div>
      <span class="sp"></span><span class="chip gold">◉ ${fmt(save.gold)}</span><span class="chip" style="color:#9ad8ff">◆ ${save.gems}</span><span class="chip">🗝️ ${save.keys}</span>
      ${back ? '' : '<button class="btn dark sm" data-a="settings">⚙</button>'}</div>`;
  };
  P.badge = function (k) { return this.notify(k) ? '<i class="dot"></i>' : ''; };
  P.notify = function (k) {
    if (k === 'gifts') return save.daily.last !== dayKey() || PLAYTIME.some((r, i) => i >= save.play.claimed && save.play.secs / 60 >= r.min);
    if (k === 'talents') return talentPointsTotal() > talentPointsSpent();
    if (k === 'pass') return this.passClaimable();
    return false;
  };
  // ================= LOBBY =================
  P.menu = function () {
    ensureMeta(); this.inGame(false);
    const gs = gearStats();
    this.show(`${this.topBar()}
      <div class="lobby">
        <div class="ltitle"><div class="title">SANDBLADE</div><div class="sub">Arena of the Setting Sun</div></div>
        <div class="lstats"><div>❤ ${100 + gs.hp}</div><div>⚔ +${Math.round(gs.dmgPct)}%</div><div>🛡 ${Math.round(gs.armor * 100)}%</div></div>
        <div class="fightbox">
          <button class="btn red big" data-a="arenas">⚔ ENTER THE ARENA</button>
          <div class="row"><button class="btn dark" data-a="duelMenu">1 v 1</button><button class="btn dark" data-a="mpMenu">Multiplayer Survival</button></div>
        </div>
      </div>
      <div class="dock">
        <button data-a="inventory"><span>🎒</span>Inventory</button>
        <button data-a="forge"><span>⚒️</span>Forge</button>
        <button data-a="chests"><span>🏺</span>Market</button>
        <button data-a="gifts"><span>🎁</span>Gifts${this.badge('gifts')}</button>
        <button data-a="talents"><span>⭐</span>Talents${this.badge('talents')}</button>
        <button data-a="pass"><span>🎖</span>Pass${this.badge('pass')}</button>
      </div>
      <div class="credit">made by Ulian Voskoboynikov · v${VERSION}</div>`, 'clear lobbyp');
    Net.wake();
    if (!save.tutorial) setTimeout(() => this.tutorialStart(), 400);
    else if (save.daily.last !== dayKey() && !this._dailyShown) { this._dailyShown = true; setTimeout(() => this.gifts('daily'), 600); }
  };
  // ================= ARENAS =================
  P.arenas = function (night = !!this._night) {
    this._night = night;
    const cards = ARENAS.map((a, i) => {
      const un = arenaUnlocked(i, night), best = (save.stages[a.id + (night ? 'N' : '')] || 0);
      return `<div class="acard ${un ? '' : 'locked'}" style="background:${night ? 'linear-gradient(135deg,#1a1f4a,#05060f)' : a.grad}" ${un ? `data-a="pickArena" data-v="${i}"` : ''}>
        <div class="aic">${un ? a.ic : '🔒'}</div><div class="an">${a.n}</div><div class="ad">${a.d}</div>
        <div class="ab">${night ? '◉ ×1.4 · Elite foes' : a.waves + ' waves'} ${best ? '· ✔ cleared' : ''}</div></div>`;
    }).join('');
    this.show(`${this.topBar('menu')}<h2>Choose your arena</h2>
      <div class="tabs"><button class="btn ${night ? 'dark' : ''}" data-a="arenas" data-v="0">☀ Day</button><button class="btn ${night ? '' : 'dark'}" data-a="arenas" data-v="1">🌙 Night</button></div>
      <div class="agrid">${cards}</div><div class="note">Clear an arena to unlock the next one and its night version.</div>`);
    this.tip('arenas', 'Every arena has its own hazard. Night arenas have elite gladiators, but they pay ×1.4 gold.');
  };
  P.pickArena = function (i) {
    const a = ARENAS[i]; this._arena = i;
    this.show(`${this.topBar('arenas')}<h2>${a.ic} ${a.n}${this._night ? ' — Night' : ''}</h2><div class="note">${a.d}</div>
      <div class="menu" style="grid-template-columns:1fr 1fr;margin-top:14px">
        <button class="btn mode red" data-a="go" data-v="stage"><span class="ic">🏆</span><span class="nm">Stage</span><span class="ds">Clear ${a.waves} waves for a big reward</span></button>
        <button class="btn mode dark" data-a="go" data-v="endless"><span class="ic">🔥</span><span class="nm">Endless</span><span class="ds">Infinite waves · best: ${save.bestWave}</span></button>
      </div>`);
  };
  // ================= INVENTORY / FORGE =================
  P.inventory = function (sel, forge) {
    ensureMeta(); this._inv = { sel, forge };
    const sortK = this._sort || 'r';
    const items = [...save.inv].sort((a, b) => sortK === 'r' ? b.r - a.r || b.lvl - a.lvl : b.lvl - a.lvl || b.r - a.r);
    const isEq = it => save.eq[it.slot] === it.id;
    const slots = Object.entries(SLOTS).map(([k, v]) => { const it = itemById(save.eq[k]); return `<div class="slot" style="border-color:${it ? RARITY[it.r].c : '#4a3a2a'}" ${it ? `data-a="invSel" data-v="${it.id}"` : ''}><span>${v.ic}</span><small>${it ? 'Lv ' + it.lvl : v.n}</small></div>`; }).join('');
    const list = items.map(it => `<div class="itm ${sel === it.id ? 'sel' : ''}" style="border-color:${RARITY[it.r].c}" data-a="invSel" data-v="${it.id}"><span>${SLOTS[it.slot].ic}</span><small>${it.lvl}</small>${isEq(it) ? '<b>E</b>' : ''}</div>`).join('');
    let det = '<div class="note">Tap an item to see its stats.</div>';
    const it = sel && itemById(sel);
    if (it) {
      const st = itemStats(it), lines = Object.entries(st).map(([k, v]) => `<div>${{ hp: '❤ Health', armor: '🛡 Armor', dmg: '⚔ Damage', dmgPct: '⚔ Damage %', speedPct: '🏃 Speed %', block: '🛡 Block' }[k]}: <b>+${k === 'armor' ? Math.round(v * 100) + '%' : v}</b></div>`).join('');
      const cost = upgradeCost(it), maxed = it.lvl >= MAX_LVL[it.r];
      det = `<div class="det"><div class="dn" style="color:${RARITY[it.r].c}">${RARITY[it.r].n} ${esc(itemName(it))}</div><div>${SLOTS[it.slot].n} · Level ${it.lvl}/${MAX_LVL[it.r]}</div>${lines}
        ${it.slot === 'weapon' ? `<div class="note" style="text-align:left">${WEAPONS[it.kind].d}</div>` : ''}
        <div class="row" style="justify-content:flex-start;margin-top:8px">${isEq(it) ? '<span class="chip">EQUIPPED</span>' : `<button class="btn sm" data-a="invEquip" data-v="${it.id}">Equip</button>`}
        ${forge ? `<button class="btn sm red" data-a="forgeUp" data-v="${it.id}" ${maxed || save.gold < cost ? 'disabled' : ''}>${maxed ? 'MAX' : '⚒ Upgrade ◉ ' + cost}</button>` : ''}
        ${!isEq(it) ? `<button class="btn sm dark" data-a="invSell" data-v="${it.id}">Sell ◉ ${20 + it.r * 40 + it.lvl * 10}</button>` : ''}</div></div>`;
    }
    const gs = gearStats();
    this.show(`${this.topBar('menu')}<h2>${forge ? '⚒ Forge' : '🎒 Inventory'}</h2>
      <div class="invwrap"><div><div class="slots">${slots}</div><div class="pstat">❤ ${100 + gs.hp} · ⚔ +${Math.round(gs.dmgPct)}% · 🛡 ${Math.round(gs.armor * 100)}% · 🏃 +${gs.speedPct}%</div>${det}</div>
      <div><div class="tabs"><button class="btn sm ${sortK === 'r' ? '' : 'dark'}" data-a="invSort" data-v="r">Rarity</button><button class="btn sm ${sortK === 'l' ? '' : 'dark'}" data-a="invSort" data-v="l">Level</button>${forge ? '' : '<button class="btn sm dark" data-a="forge">⚒ Forge</button>'}</div><div class="ilist">${list}</div></div></div>`);
    this.tip(forge ? 'forge' : 'inventory', forge ? 'Pick an item and pay gold to level it up. Rarer items reach higher levels.' : 'Tap an item to see its stats, then equip it. Your gladiator wears everything you equip.');
  };
  // ================= MARKET (chests) =================
  P.chests = function (opened) {
    const C = [
      { k: 'w', n: 'Wooden Crate', ic: '📦', price: 150, cur: 'gold', luck: 0, d: 'One random item. Mostly common.' },
      { k: 'b', n: 'Bronze-bound Chest', ic: '🧰', price: 25, cur: 'gems', luck: 0.8, d: 'Better odds for Rare and Epic.' },
      { k: 'k', n: 'Locked Reliquary', ic: '🗝️', price: 1, cur: 'keys', luck: 1.8, d: 'Opens with a key. Great odds for Epic and Legendary.' },
    ];
    const cards = C.map(c => { const have = c.cur === 'gold' ? save.gold : c.cur === 'gems' ? save.gems : save.keys; return `<div class="card"><div style="font-size:46px;text-align:center">${c.ic}</div><div class="t">${c.n}</div><div class="d">${c.d}</div><div class="p"><button class="btn sm" data-a="openChest" data-v="${c.k}" ${have < c.price ? 'disabled' : ''}>${c.cur === 'gold' ? '◉' : c.cur === 'gems' ? '◆' : '🗝️'} ${c.price}</button></div></div>`; }).join('');
    const res = opened ? `<div class="reveal" style="border-color:${RARITY[opened.r].c}"><div style="font-size:52px">${SLOTS[opened.slot].ic}</div><div style="color:${RARITY[opened.r].c};font-weight:900">${RARITY[opened.r].n}</div><div><b>${esc(itemName(opened))}</b></div><button class="btn sm" data-a="invSel" data-v="${opened.id}">View</button></div>` : '';
    this.show(`${this.topBar('menu')}<h2>🏺 Market</h2>${res}<div class="grid">${cards}</div><div class="note">Gems come from the Battle Pass, daily gifts and stage rewards. Keys come from playtime gifts.</div>`);
    this._chests = C;
  };
  P.openChest = function (k) {
    const c = this._chests.find(x => x.k === k); if (!c) return;
    if (c.cur === 'gold') { if (save.gold < c.price) return; save.gold -= c.price; } else if (c.cur === 'gems') { if (save.gems < c.price) return; save.gems -= c.price; } else { if (save.keys < c.price) return; save.keys -= c.price; }
    const it = randomItem(c.luck); save.inv.push(it); persist(); Snd.play(it.r >= 2 ? 'level' : 'buy'); this.chests(it);
  };
  // ================= GIFTS =================
  P.gifts = function (tab = 'daily') {
    ensureMeta(); this._gt = tab;
    const T2 = (k, n) => `<button class="btn sm ${tab === k ? '' : 'dark'}" data-a="gifts" data-v="${k}">${n}</button>`;
    const icon = r => r.item ? (r.item >= 3 ? '👑' : r.item >= 2 ? '💎' : '🎁') : r.gems ? '◆' : r.keys ? '🗝️' : '◉';
    const lbl = r => [r.gold && r.gold + ' gold', r.gems && r.gems + ' gems', r.keys && r.keys + ' key', r.item && (r.item >= 3 ? 'Legendary-odds item' : r.item >= 2 ? 'Epic-odds item' : 'Random item')].filter(Boolean).join(' + ');
    let body = '';
    if (tab === 'daily') {
      const can = save.daily.last !== dayKey(); const day = can ? (save.daily.streak % 7) : ((save.daily.streak - 1) % 7);
      body = `<div class="note">Come back every day to keep your streak. Day ${save.daily.streak % 7 + (can ? 1 : 0)} of 7.</div><div class="gridr">${DAILY.map((r, i) => `<div class="rcell ${i < day || (!can && i === day) ? 'got' : i === day && can ? 'can' : ''}"><b>Day ${i + 1}</b><span>${icon(r)}</span><small>${lbl(r)}</small></div>`).join('')}</div>
        <div class="row"><button class="btn red" data-a="claimDaily" ${can ? '' : 'disabled'}>${can ? 'Claim today' : 'Come back tomorrow'}</button></div>`;
    } else if (tab === 'time') {
      const mins = save.play.secs / 60;
      body = `<div class="note">Time spent fighting today: <b>${Math.floor(mins)} min</b>. Rewards reset every day.</div><div class="gridr">${PLAYTIME.map((r, i) => { const got = i < save.play.claimed, can = !got && mins >= r.min && i === save.play.claimed; return `<div class="rcell ${got ? 'got' : can ? 'can' : ''}" ${can ? 'data-a="claimTime"' : ''}><b>${r.min} min</b><span>${icon(r)}</span><small>${lbl(r)}</small></div>`; }).join('')}</div>`;
    } else {
      body = `<div class="note">Clear each arena's ${15} waves to claim its stage chest.</div><div class="gridr">${ARENAS.flatMap(a => [a.id, a.id + 'N']).map(id => { const a = ARENAS.find(x => id.startsWith(x.id)); const n = id.endsWith('N'); const cl = save.stages[id] || 0, got = (save.stageClaim || {})[id]; return `<div class="rcell ${got ? 'got' : cl ? 'can' : ''}" ${cl && !got ? `data-a="claimStage" data-v="${id}"` : ''}><b>${a.ic} ${n ? '🌙' : '☀'}</b><span>💎</span><small>${a.n}</small></div>`; }).join('')}</div>`;
    }
    this.show(`${this.topBar('menu')}<h2>🎁 Gifts</h2><div class="tabs">${T2('daily', 'Daily streak')}${T2('time', 'Playtime')}${T2('stage', 'Stage chests')}</div>${body}${this._lastGot ? `<div class="rew">${this._lastGot.map(g => `<div><span class="ic">${g[0]}</span>${g[1]}</div>`).join('')}</div>` : ''}`);
    this._lastGot = null;
  };
  P.claim = function (r) { this._lastGot = grantReward(r); Snd.play('level'); };
  // ================= TALENTS =================
  P.talents = function () {
    const left = talentPointsTotal() - talentPointsSpent();
    const cards = TALENTS.map(t => `<div class="card"><div style="font-size:30px">${t.ic}</div><div class="t">${t.n} <span class="chip">${T(t.id)}/${t.max}</span></div><div class="d">${t.d}</div><div class="stat"><i><b style="width:${T(t.id) / t.max * 100}%"></b></i></div><div class="p"><button class="btn sm" data-a="talentUp" data-v="${t.id}" ${left > 0 && T(t.id) < t.max ? '' : 'disabled'}>+ 1</button></div></div>`).join('');
    this.show(`${this.topBar('menu')}<h2>⭐ Talents</h2><div class="row" style="margin-bottom:10px"><span class="chip">Points: ${left}</span><button class="btn sm dark" data-a="talentReset">Reset (◉ 200)</button></div><div class="grid">${cards}</div><div class="note">You earn 1 talent point every level.</div>`);
    this.tip('talents', 'Each level gives you a point. Spend it on the gladiator you want to be.');
  };
  // ================= SKILLS (in-run) =================
  P.skillPick = function () {
    const g = this.g, own = g.p.skills.map(s => s.id);
    const pool = Object.keys(SKILLS).filter(k => !own.includes(k)).sort(() => Math.random() - 0.5).slice(0, 3);
    this._skillOffer = pool;
    setTimeout(() => this.renderSkillPick(), 50);
  };
  P.renderSkillPick = function (chosen) {
    const g = this.g, full = g.p.skills.length >= 2;
    const cards = this._skillOffer.map(k => `<div class="skc ${chosen === k ? 'sel' : ''}" data-a="skillTake" data-v="${k}"><div class="ski">${SKILLS[k].ic}</div><div class="t">${SKILLS[k].n}</div><div class="d">${SKILLS[k].d}</div><div class="d">Cooldown ${SKILLS[k].cd}s</div></div>`).join('');
    const rep = full && chosen ? `<h3>Replace which skill?</h3><div class="row">${g.p.skills.map((s, i) => `<button class="btn dark" data-a="skillReplace" data-v="${i}">${SKILLS[s.id].ic} ${SKILLS[s.id].n}</button>`).join('')}<button class="btn dark sm" data-a="skillSkip">Keep both</button></div>` : '';
    this.show(`<h2>⚡ New Skill</h2><div class="note">Choose one. You can hold up to 2 skills${isTouch ? ' (the buttons next to ⚔)' : ' (keys 1 and 2)'}.</div><div class="skrow">${cards}</div>${rep}<div class="row" style="margin-top:10px"><button class="btn dark sm" data-a="skillSkip">Skip</button></div>`);
    this._skillChosen = chosen;
  };
  // ================= GUIDE / TUTORIAL =================
  P.guide = function (text, opts = {}) {
    let el = $('#guide'); if (!el) { el = document.createElement('div'); el.id = 'guide'; document.body.appendChild(el); }
    el.innerHTML = `<div class="gport">${BRANN}<b>Doctore Brann</b></div><div class="gbox"><div class="gtxt">${text}</div><div class="row" style="justify-content:flex-end">${opts.skip ? '<button class="btn dark sm" id="gSkip">Skip tutorial</button>' : ''}<button class="btn sm" id="gNext">${opts.next || 'Got it'}</button></div></div>`;
    el.className = 'on' + (opts.top ? ' top' : '');
    document.querySelectorAll('.hl').forEach(x => x.classList.remove('hl'));
    if (opts.hl) document.querySelectorAll(opts.hl).forEach(x => x.classList.add('hl'));
    $('#gNext').onclick = () => { Snd.play('ui'); el.className = ''; document.querySelectorAll('.hl').forEach(x => x.classList.remove('hl')); opts.onNext && opts.onNext(); };
    if (opts.skip) $('#gSkip').onclick = () => { Snd.play('ui'); el.className = ''; document.querySelectorAll('.hl').forEach(x => x.classList.remove('hl')); save.tutorial = 1; save.tips = Object.fromEntries(['arenas', 'inventory', 'forge', 'talents', 'fight'].map(k => [k, 1])); persist(); };
  };
  P.tip = function (key, text) { if (!save.tutorial || save.tips[key]) return; save.tips[key] = 1; persist(); this.guide(text); };
  P.tutorialStart = function () {
    const steps = [
      { t: `Ave, recruit! I am <b>Doctore Brann</b>. I trained champions in this sand for thirty years. Let me show you around. You can skip me any time.` },
      { t: 'This is where you <b>enter the arena</b>. Pick a map, day or night, then fight a 15-wave Stage or Endless waves.', hl: '[data-a=arenas]' },
      { t: 'Your <b>Inventory</b> holds your gear: helmet, armor, bracers, greaves, weapon and shield. Rarer gear is stronger.', hl: '[data-a=inventory]' },
      { t: 'At the <b>Forge</b> you spend gold to level up your gear.', hl: '[data-a=forge]' },
      { t: 'The <b>Market</b> sells chests with random gear. Keys open the best ones.', hl: '[data-a=chests]' },
      { t: '<b>Gifts</b> has your daily streak, rewards for time spent fighting, and stage chests. Visit every day!', hl: '[data-a=gifts]' },
      { t: '<b>Talents</b>: every level gives you a point to spend on health, damage, speed and more.', hl: '[data-a=talents]' },
      { t: 'Now let\'s fight! I\'ll teach you the moves in your first battle.', next: 'To the arena!' },
    ];
    let i = 0; const go = () => { if (i >= steps.length) { save.tutorial = 1; persist(); this.begin({ mode: 'survival', arena: 'sunfall', stage: true, tutorial: true }); return; } const s = steps[i++]; this.guide(s.t, { hl: s.hl, skip: true, next: s.next || 'Next', onNext: go }); };
    go();
  };
  // combat lessons shown during the first fight
  P.combatTutorial = function () {
    const L = isTouch ? [
      'Use the <b>left side</b> of the screen to move and <b>drag the right side</b> to look around.',
      'Tap <b>⚔</b> to attack. <b>Hold ⚔</b> to charge a heavy attack that breaks guards.',
      'Hold <b>🛡</b> to block. Tap it <b>just before a hit lands</b> to PARRY and stun your enemy!',
      '<b>KICK</b> pushes enemies into walls and fire. <b>⚡</b> casts lightning with mana. <b>DASH</b> dodges.',
      'A <b>!</b> over an enemy means they\'re about to strike. Clear waves, buy gear in the shop, and every 8 waves pick a new skill. Good luck!',
    ] : [
      '<b>WASD</b> to move, <b>mouse</b> to look, <b>Shift</b> to sprint, <b>Space</b> to jump.',
      '<b>Left click</b> to attack. <b>Hold</b> it to charge a heavy attack that breaks guards.',
      'Hold <b>right click</b> to block. Press it <b>just before a hit lands</b> to PARRY and stun!',
      '<b>F</b> kicks enemies into walls and fire, <b>Q</b> casts lightning, <b>C</b> dashes, <b>R</b> drinks a potion.',
      'A <b>!</b> over an enemy means they\'re about to strike. Clear waves, shop between them, and every 8 waves pick a skill (keys <b>1</b>/<b>2</b>). Good luck!',
    ];
    let i = 0; const g = this.g;
    const go = () => { if (i >= L.length) { g.paused = false; In.enabled = true; if (!isTouch) $('#c').requestPointerLock?.(); return; } g.paused = true; In.enabled = false; document.exitPointerLock?.(); this.guide(L[i++], { skip: true, top: true, next: i === L.length ? 'Fight!' : 'Next', onNext: go }); };
    go();
  };
}
