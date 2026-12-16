// SANDBLADE ARENA — made by Ulian Voskoboynikov
import * as THREE from 'three';
import { Game } from './game.js';
import { UI } from './ui.js';
import { installLobby } from './lobby.js';
import { ensureMeta } from './meta.js';
installLobby(UI); ensureMeta();
import { initInput, In, isTouch } from './input.js';
import { save } from './data.js';
import { Humanoid, setOutlines } from './char.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { skinWeapon } from './view.js';
import { Fighter3D, loadAssets } from './fighter.js';

Humanoid.prototype._skinFn = skinWeapon; Fighter3D.prototype._skinFn = skinWeapon;
const canvas = document.getElementById('c');
const q = save.settings.quality ?? (isTouch ? 0 : 1);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: q >= 1, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = q >= 1; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setOutlines(false);
const ui = new UI();
ui.show('<div class="title">SANDBLADE</div><div class="sub">Loading the arena…</div><div class="spin"></div>', 'clear');
await loadAssets();
const game = new Game(renderer, ui);
ui.bind(game);
const pmrem = new THREE.PMREMGenerator(renderer); game.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; game.vm.scene.environment = game.scene.environment;
window.__game = game; window.__mk = look => { const m = new Fighter3D(look); return m; };
initInput((fromLock) => ui.pause(fromLock));
function resize() {
  const w = innerWidth, h = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, q >= 2 ? 2 : q >= 1 ? 1.5 : (isTouch ? 1.25 : 1));
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  game.resize(w, h); ui.resize(w, h, Math.min(devicePixelRatio || 1, 2));
}
addEventListener('resize', resize); resize();
ui.menu();
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000; last = now; dt = Math.min(dt, 1 / 20);
  game.update(dt);
  game.render();
  ui.hud(dt);
}
requestAnimationFrame(loop);
document.addEventListener('visibilitychange', () => { if (document.hidden && game.running && !game.online) ui.pause(true); });
