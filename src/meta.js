// Progression: gear items with rarity, talents, arenas, rewards (Sandblade Arena originals)
import { WEAPONS, SHIELDS, save, persist } from './data.js';

export const RARITY = [
  { n: 'Common', c: '#b8bfc7', mul: 1.0, w: 60 },
  { n: 'Rare', c: '#4aa8ff', mul: 1.25, w: 28 },
  { n: 'Epic', c: '#b26bff', mul: 1.55, w: 10 },
  { n: 'Legendary', c: '#ffb020', mul: 1.95, w: 2 },
];
export const SLOTS = {
  head: { n: 'Helmet', ic: '⛑️' }, body: { n: 'Armor', ic: '🦺' }, hands: { n: 'Bracers', ic: '🧤' },
  feet: { n: 'Greaves', ic: '👢' }, weapon: { n: 'Weapon', ic: '🗡️' }, shield: { n: 'Shield', ic: '🛡️' },
};
const ARMOR_NAMES = {
  head: ['Leather Cap', 'Bronze Galea', 'Iron Visor Helm', 'Sunforged Helm'],
  body: ['Hide Harness', 'Bronze Cuirass', 'Iron Lorica', 'Sunforged Cuirass'],
  hands: ['Linen Wraps', 'Bronze Bracers', 'Iron Manica', 'Sunforged Bracers'],
  feet: ['Leather Shinwraps', 'Bronze Greaves', 'Iron Greaves', 'Sunforged Greaves'],
};
let uid = Date.now() % 100000;
export function rollRarity(luck = 0) {
  const tot = RARITY.reduce((a, r, i) => a + r.w * (1 + luck * i), 0); let x = Math.random() * tot;
  for (let i = 0; i < RARITY.length; i++) { x -= RARITY[i].w * (1 + luck * i); if (x <= 0) return i; }
  return 0;
}
export function makeItem(slot, rarity = rollRarity(), kind) {
  const it = { id: 'i' + (uid++) + Math.floor(Math.random() * 1000), slot, r: rarity, lvl: 1 };
  if (slot === 'weapon') it.kind = kind || ['club', 'gladius', 'spatha', 'axe', 'mace', 'spear', 'hammer', 'sunblade'][Math.min(7, Math.floor(Math.random() * (3 + rarity * 2)))];
  else if (slot === 'shield') it.kind = kind || ['wood', 'bronze', 'tower'][Math.min(2, Math.floor(Math.random() * (1 + rarity)))];
  else it.kind = kind ?? Math.min(3, rarity);
  return it;
}
export function randomItem(luck = 0) { const s = Object.keys(SLOTS); return makeItem(s[(Math.random() * s.length) | 0], rollRarity(luck)); }
export function itemName(it) {
  if (it.slot === 'weapon') return WEAPONS[it.kind].n;
  if (it.slot === 'shield') return SHIELDS[it.kind].n;
  return ARMOR_NAMES[it.slot][it.kind];
}
// stats contributed by an item
export function itemStats(it) {
  const m = RARITY[it.r].mul * (1 + (it.lvl - 1) * 0.12);
  switch (it.slot) {
    case 'weapon': return { dmg: Math.round(WEAPONS[it.kind].dmg * m) - WEAPONS[it.kind].dmg };
    case 'shield': return { hp: Math.round(6 * m), block: Math.round(3 * m) };
    case 'head': return { hp: Math.round((8 + it.kind * 6) * m), armor: +(0.02 + it.kind * 0.015) * m };
    case 'body': return { hp: Math.round((18 + it.kind * 12) * m), armor: +(0.04 + it.kind * 0.025) * m };
    case 'hands': return { hp: Math.round((5 + it.kind * 4) * m), dmgPct: Math.round((3 + it.kind * 2) * m) };
    case 'feet': return { hp: Math.round((6 + it.kind * 5) * m), speedPct: Math.round((2 + it.kind) * m) };
  }
  return {};
}
export const upgradeCost = it => Math.round(40 * Math.pow(1.45, it.lvl - 1) * (1 + it.r * 0.6));
export const MAX_LVL = [10, 15, 20, 25];

export const TALENTS = [
  { id: 'vit', n: 'Vitality', ic: '❤️', d: '+8 max HP per point', max: 10 },
  { id: 'mig', n: 'Might', ic: '💪', d: '+4% damage per point', max: 10 },
  { id: 'end', n: 'Endurance', ic: '⚡', d: '+6% stamina regen per point', max: 10 },
  { id: 'arc', n: 'Arcana', ic: '🔮', d: '+6 max mana per point', max: 10 },
  { id: 'grd', n: 'Greed', ic: '◉', d: '+5% gold per point', max: 10 },
  { id: 'swf', n: 'Swiftness', ic: '🏃', d: '+2% move speed per point', max: 10 },
  { id: 'ste', n: 'Steel Skin', ic: '🛡️', d: '+1.5% damage reduction per point', max: 10 },
  { id: 'crt', n: 'Executioner', ic: '🎯', d: '+5% headshot damage per point', max: 10 },
];
export const talentPointsTotal = () => Math.max(0, save.level - 1);
export const talentPointsSpent = () => Object.values(save.talents || {}).reduce((a, b) => a + b, 0);
export const T = id => (save.talents && save.talents[id]) || 0;

// ---------- arenas ----------
export const ARENAS = [
  { id: 'sunfall', n: 'Sunfall Colosseum', d: 'Golden sand, fire grates and a roaring crowd.', waves: 15, ic: '☀️', grad: 'linear-gradient(135deg,#f6c56a,#c2410c)' },
  { id: 'grove', n: 'Emerald Grove', d: 'An overgrown forest bowl with poison bogs.', waves: 15, ic: '🌳', grad: 'linear-gradient(135deg,#9ad06a,#24502a)' },
  { id: 'salt', n: 'Salt Flats', d: 'Blinding white crust and sudden wind gusts.', waves: 15, ic: '🌬️', grad: 'linear-gradient(135deg,#fff6e0,#c9a87a)' },
  { id: 'ash', n: 'Ashmaw Caldera', d: 'Cracked basalt ringed by pools of lava.', waves: 15, ic: '🌋', grad: 'linear-gradient(135deg,#ff8a3d,#3a1a14)' },
  { id: 'frost', n: 'Frostgate', d: 'Snowbound arena with slippery ice sheets.', waves: 15, ic: '❄️', grad: 'linear-gradient(135deg,#e8f6ff,#4a7aa8)' },
  { id: 'storm', n: 'Storm Citadel', d: 'Lightning strikes the sand — watch the glowing rings.', waves: 15, ic: '⛈️', grad: 'linear-gradient(135deg,#8a7ad8,#1a1a3a)' },
];
export const arenaUnlocked = (i, night) => i === 0 && !night ? true : night ? (save.stages[ARENAS[i].id] || 0) >= 1 : (save.stages[ARENAS[i - 1].id] || 0) >= 1;

// ---------- rewards ----------
export const DAILY = [
  { gold: 120 }, { gems: 5 }, { item: 1 }, { gold: 300 }, { gems: 10 }, { item: 2 }, { gold: 800, item: 3 },
];
export const PLAYTIME = [
  { min: 2, gold: 100 }, { min: 5, gold: 250 }, { min: 10, item: 1 }, { min: 15, gems: 5 }, { min: 20, gold: 600 }, { min: 30, item: 2 },
];
export const STAGE_REWARDS = { gold: 500, gems: 10, item: 2 };
export const dayKey = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

export function ensureMeta() {
  save.inv = save.inv || [];
  save.eq = save.eq || {};
  save.talents = save.talents || {};
  save.stages = save.stages || {};
  save.daily = save.daily || { streak: 0, last: 0 };
  save.play = save.play || { secs: 0, claimed: 0, day: 0 };
  save.keys = save.keys || 0;
  if (save.play.day !== dayKey()) { save.play = { secs: 0, claimed: 0, day: dayKey() }; }
  if (!save.inv.length) {
    // starter kit
    const w = makeItem('weapon', 0, 'club'), s = makeItem('shield', 0, 'wood'), h = makeItem('hands', 0, 0);
    save.inv.push(w, s, h); save.eq = { weapon: w.id, shield: s.id, hands: h.id };
  }
  persist();
}
export const itemById = id => save.inv.find(i => i.id === id);
export const equipped = slot => itemById(save.eq[slot]);
// combined player stats from gear + talents
export function gearStats() {
  const s = { hp: 0, armor: 0, dmg: 0, dmgPct: 0, speedPct: 0, block: 0 };
  for (const slot of Object.keys(SLOTS)) { const it = equipped(slot); if (!it) continue; const st = itemStats(it); for (const k in st) s[k] += st[k]; }
  s.hp += T('vit') * 8; s.dmgPct += T('mig') * 4; s.speedPct += T('swf') * 2; s.armor += T('ste') * 0.015;
  s.armor = Math.min(0.6, s.armor);
  return s;
}
// visual armor tier per slot (0..4) from equipped gear
export function gearTiers() {
  const t = s => { const it = equipped(s); return it ? 1 + it.kind : 0; };
  return { head: t('head'), body: t('body'), hands: t('hands'), feet: t('feet') };
}
export function grantReward(r) {
  const got = [];
  if (r.gold) { const g = Math.round(r.gold * (1 + T('grd') * 0.05)); save.gold += g; got.push(['◉', g + ' gold']); }
  if (r.gems) { save.gems += r.gems; got.push(['◆', r.gems + ' gems']); }
  if (r.keys) { save.keys += r.keys; got.push(['🗝️', r.keys + ' key']); }
  if (r.item) { const it = randomItem(r.item * 0.6); save.inv.push(it); got.push([SLOTS[it.slot].ic, `<span style="color:${RARITY[it.r].c}">${RARITY[it.r].n} ${itemName(it)}</span>`]); }
  persist(); return got;
}
