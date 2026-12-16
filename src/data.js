// SANDBLADE ARENA — game data. Original game made by Ulian Voskoboynikov.
export const VERSION = '1.0.0';
export const SERVER_URL = 'https://sandblade-arena.onrender.com';

export const WEAPONS = {
  fists:  { n: 'Bare Fists',     dmg: 8,  reach: 1.7, cd: 0.36, st: 5,  kb: 2.0, kind: 'fist',  price: 0,    lvl: 1,  d: 'Fast jabs. Every gladiator starts here.' },
  club:   { n: 'Oak Club',       dmg: 13, reach: 2.0, cd: 0.50, st: 8,  kb: 3.0, kind: 'blunt', price: 0,    lvl: 1,  d: 'Heavy wood. Simple and honest.' },
  gladius:{ n: 'Gladius',        dmg: 16, reach: 2.1, cd: 0.46, st: 9,  kb: 2.4, kind: 'blade', price: 120,  lvl: 2,  d: 'Short legion blade. Quick and balanced.' },
  spatha: { n: 'Spatha',         dmg: 21, reach: 2.5, cd: 0.58, st: 12, kb: 2.8, kind: 'blade', price: 320,  lvl: 4,  d: 'Long cavalry sword with great reach.' },
  axe:    { n: 'Bearded Axe',    dmg: 26, reach: 2.2, cd: 0.70, st: 15, kb: 3.2, kind: 'axe',   price: 450,  lvl: 6,  pierce: 0.5, d: 'Cleaves through armor.' },
  mace:   { n: 'Flanged Mace',   dmg: 24, reach: 2.1, cd: 0.66, st: 14, kb: 3.6, kind: 'blunt', price: 520,  lvl: 7,  stun: 0.25, d: 'Rings helmets. Chance to stun.' },
  spear:  { n: 'Hasta Spear',    dmg: 19, reach: 3.2, cd: 0.56, st: 11, kb: 2.6, kind: 'spear', price: 600,  lvl: 9,  d: 'Keep enemies at the tip.' },
  hammer: { n: 'Titan Maul',     dmg: 42, reach: 2.4, cd: 1.05, st: 24, kb: 6.0, kind: 'hammer',price: 1100, lvl: 12, twoHand: true, d: 'Two hands. Sends men flying.' },
  sunblade:{n: 'Sunforged Blade',dmg: 34, reach: 2.7, cd: 0.55, st: 12, kb: 3.4, kind: 'blade', price: 2400, lvl: 18, glow: 0xffb040, d: 'Legendary. Burns with arena fire.' },
};
export const WEAPON_KEYS = Object.keys(WEAPONS);

export const SHIELDS = {
  none:   { n: 'No Shield',      block: 0.55, parry: 0.20, st: 1.0,  speed: 1.0,  price: 0,   lvl: 1, d: 'Block with your arms. Risky.' },
  wood:   { n: 'Wooden Parma',   block: 0.72, parry: 0.24, st: 0.85, speed: 1.0,  price: 0,   lvl: 1, d: 'Light round shield.' },
  bronze: { n: 'Bronze Aspis',   block: 0.84, parry: 0.26, st: 0.7,  speed: 0.97, price: 380, lvl: 5, d: 'Solid bronze. Shrugs off blows.' },
  tower:  { n: 'Legion Scutum',  block: 0.93, parry: 0.22, st: 0.55, speed: 0.9,  price: 900, lvl: 10, d: 'A wall you can carry. Slower feet.' },
};
export const SHIELD_KEYS = Object.keys(SHIELDS);

// armor tiers: hp bonus + damage reduction
export const ARMORS = [
  { n: 'Rags',        hp: 0,   red: 0.00, price: 0,    lvl: 1,  c: 0x8a6a48, m: 0x6f5233 },
  { n: 'Leather',     hp: 20,  red: 0.08, price: 150,  lvl: 2,  c: 0x8a5a2b, m: 0x5c3a1a },
  { n: 'Bronze',      hp: 40,  red: 0.15, price: 500,  lvl: 6,  c: 0xc98b3c, m: 0x8a5a1f },
  { n: 'Iron',        hp: 65,  red: 0.22, price: 1200, lvl: 11, c: 0xa7b0ba, m: 0x5f6873 },
  { n: 'Champion',    hp: 100, red: 0.30, price: 3000, lvl: 16, c: 0xf0c64a, m: 0x9b7412 },
];

export const TUNICS = [0xb3261e, 0x1f5fb3, 0x2f8f3a, 0x7b2fa8, 0xd07a12, 0x2b2b2b, 0xe9e3d2, 0x0f8b8d];
export const SKINS = [0xd9a27a, 0xc08458, 0x8d5a3b, 0xe6b48e, 0xa8704a, 0x6b4329];
export const CRESTS = [0xd22222, 0xf5f5f5, 0x222222, 0x2a6fd6, 0xf2b705, 0x22aa55];

// enemy archetypes
export const ENEMIES = {
  brawler: { n: 'Brawler',    hp: 45,  dmg: 7,  w: 'fists',   s: 'none',  spd: 4.6, arm: 0, wind: 0.42, sc: 1.0, gold: 6 },
  clubman: { n: 'Clubber',    hp: 60,  dmg: 10, w: 'club',    s: 'none',  spd: 4.0, arm: 0, wind: 0.55, sc: 1.0, gold: 8 },
  sword:   { n: 'Legionary',  hp: 75,  dmg: 12, w: 'gladius', s: 'wood',  spd: 3.9, arm: 1, wind: 0.5,  sc: 1.0, gold: 12, blocks: 0.35 },
  spear:   { n: 'Hastatus',   hp: 70,  dmg: 13, w: 'spear',   s: 'none',  spd: 3.8, arm: 1, wind: 0.55, sc: 1.0, gold: 12 },
  axe:     { n: 'Reaver',     hp: 90,  dmg: 18, w: 'axe',     s: 'none',  spd: 3.7, arm: 2, wind: 0.7,  sc: 1.05, gold: 16 },
  javelin: { n: 'Skirmisher', hp: 55,  dmg: 14, w: 'spear',   s: 'none',  spd: 4.2, arm: 0, wind: 0.8,  sc: 0.98, gold: 14, ranged: true },
  brute:   { n: 'Brute',      hp: 190, dmg: 26, w: 'hammer',  s: 'none',  spd: 3.0, arm: 2, wind: 0.95, sc: 1.32, gold: 30, heavy: true },
  champion:{ n: 'Champion',   hp: 520, dmg: 30, w: 'sunblade',s: 'bronze',spd: 3.9, arm: 4, wind: 0.6,  sc: 1.45, gold: 120, boss: true, blocks: 0.3 },
};

export const LADDER = [
  { n: 'Pip the Pitiful',     t: 'brawler', lvl: 1 },
  { n: 'Gorm Twotooth',       t: 'clubman', lvl: 2 },
  { n: 'Vessa Quickfoot',     t: 'sword',   lvl: 3 },
  { n: 'Old Thane Brask',     t: 'spear',   lvl: 4 },
  { n: 'Mudhook Ralt',        t: 'axe',     lvl: 5 },
  { n: 'Kassia Ironveil',     t: 'sword',   lvl: 7 },
  { n: 'The Butcher Ox',      t: 'brute',   lvl: 8 },
  { n: 'Sable Nightstep',     t: 'spear',   lvl: 10 },
  { n: 'Drogan the Wall',     t: 'brute',   lvl: 12 },
  { n: 'Aurex, Sun-Blooded',  t: 'champion',lvl: 14 },
];

export const NAMES = ['Brakka','Tull','Varo','Dresk','Murn','Calix','Ostra','Fenn','Gaius','Rhok','Sabo','Ilyr','Tarq','Vexa','Junno','Krell','Orrin','Lucan','Mago','Pell','Hask','Zeno','Quill','Dunmar','Edrin','Fosk'];

export const xpForLevel = l => Math.round(100 * Math.pow(l, 1.45));

// level-up rewards (beyond gold)
export const LEVEL_REWARDS = {
  2: { gold: 100, item: ['w', 'gladius'] },
  3: { gold: 120, item: ['a', 1] },
  4: { gold: 150 },
  5: { gold: 180, item: ['s', 'bronze'] },
  6: { gold: 200 },
  8: { gold: 260, item: ['w', 'axe'] },
  10: { gold: 400, item: ['a', 2] },
  12: { gold: 450 },
  15: { gold: 700, item: ['w', 'hammer'] },
  20: { gold: 1500, item: ['w', 'sunblade'] },
};

const SAVE_KEY = 'sandblade3d_v1';
const defaults = () => ({
  name: 'Gladiator' + Math.floor(100 + Math.random() * 900),
  level: 1, xp: 0, gold: 200, kills: 0, wins: 0,
  weapon: 'club', shield: 'wood', armor: 0, tunic: 0, skin: 0, crest: 0,
  owned: { w: { fists: 1, club: 1 }, s: { none: 1, wood: 1 }, a: { 0: 1 } },
  ladder: 0, prestige: 0, bestWave: 0, bestWaveMP: 0, gems: 0,
  passXp: 0, passClaimed: 0, outfit: 'default', wskin: 'steel', outfits: { default: 1 }, wskins: { steel: 1 }, crests: {},
  settings: { sens: 1, sfx: 0.8, music: 0.45, quality: (('ontouchstart' in window) || navigator.maxTouchPoints > 0) ? 0 : 2, fov: 75, blood: 1, shake: 1, invert: 0, autoAim: 1 },
  tutorial: 0, tips: {},
});
export let save;
try { save = Object.assign(defaults(), JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); }
catch (e) { save = defaults(); }
save.settings = Object.assign(defaults().settings, save.settings || {});
export const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };

// ---------- cosmetics ----------
// outfits recolor tunic/crest and tint armor
export const OUTFITS = [
  { id: 'default', n: 'Recruit', tunic: null, crest: null },
  { id: 'crimson', n: 'Crimson Wolf', tunic: 0x8e1b1b, crest: 0x111111, hair: 0x111111 },
  { id: 'azure', n: 'Azure Tide', tunic: 0x1d4fa3, crest: 0xffffff },
  { id: 'jade', n: 'Jade Serpent', tunic: 0x1f7a4a, crest: 0xf2c14e },
  { id: 'ember', n: 'Ember Lord', tunic: 0xc2410c, crest: 0xffd166, armorTint: 0xff8a3d },
  { id: 'shadow', n: 'Night Veil', tunic: 0x18181f, crest: 0x6d28d9, armorTint: 0x3a3a48 },
  { id: 'frost', n: 'Frost Warden', tunic: 0x8fd3ff, crest: 0xe0f2ff, armorTint: 0xbfe6ff },
  { id: 'royal', n: 'Imperial Purple', tunic: 0x5a1e5c, crest: 0xf2c14e, armorTint: 0xf0c64a },
  { id: 'sun', n: 'Sunfall Champion', tunic: 0xf2c14e, crest: 0xc2410c, armorTint: 0xffd166 },
];
export const WSKINS = [
  { id: 'steel', n: 'Steel', c: null, glow: 0 },
  { id: 'gilded', n: 'Gilded', c: 0xf2c14e, glow: 0 },
  { id: 'obsidian', n: 'Obsidian', c: 0x2a2433, glow: 0x6d28d9 },
  { id: 'frost', n: 'Frostbite', c: 0xa8e1ff, glow: 0x5ab8ff },
  { id: 'ember', n: 'Ember', c: 0xff7a2f, glow: 0xff5a10 },
  { id: 'jade', n: 'Jade', c: 0x3fbf7f, glow: 0x1f9f5f },
];
// battle pass: 30 tiers, each needs PASS_XP
export const PASS_XP = 400;
export const PASS = [];
(() => {
  const r = [
    ['gold', 100], ['outfit', 'crimson'], ['gold', 150], ['crest', 0x2a6fd6], ['wskin', 'gilded'],
    ['gold', 200], ['outfit', 'azure'], ['gold', 250], ['gems', 5], ['wskin', 'jade'],
    ['gold', 300], ['outfit', 'jade'], ['gold', 300], ['crest', 0x22aa55], ['wskin', 'frost'],
    ['gold', 350], ['outfit', 'frost'], ['gold', 400], ['gems', 10], ['wskin', 'ember'],
    ['gold', 450], ['outfit', 'ember'], ['gold', 500], ['outfit', 'shadow'], ['wskin', 'obsidian'],
    ['gold', 600], ['outfit', 'royal'], ['gold', 800], ['gems', 25], ['outfit', 'sun'],
  ];
  r.forEach((x, i) => PASS.push({ tier: i + 1, kind: x[0], v: x[1] }));
})();
