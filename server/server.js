// Sandblade Arena — online relay server (rooms + message relay) and web host
// made by Ulian Voskoboynikov
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 10000;
const WWW = path.join(__dirname, '..', 'www');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.png': 'image/png', '.json': 'application/json', '.css': 'text/css', '.ico': 'image/x-icon', '.apk': 'application/vnd.android.package-archive', '.zip': 'application/zip' };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/health') { res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }); return res.end('ok ' + rooms.size + ' rooms'); }
  let f = path.normalize(path.join(WWW, url === '/' ? 'index.html' : url));
  if (!f.startsWith(WWW)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const rooms = new Map(); // code -> {code, mode, host, players: Map(id -> {ws,name,look}), started}
let nextId = 1;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => { let c; do { c = ''; for (let i = 0; i < 5; i++) c += LETTERS[(Math.random() * LETTERS.length) | 0]; } while (rooms.has(c)); return c; };
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const roomInfo = r => ({ t: 'room', code: r.code, mode: r.mode, host: r.host, players: [...r.players.entries()].map(([id, p]) => ({ id, name: p.name, look: p.look })) });
const broadcastRoom = r => { const info = roomInfo(r); for (const [id, p] of r.players) send(p.ws, Object.assign({}, info, { you: id })); };
const clean = s => String(s || '').replace(/[<>]/g, '').slice(0, 16) || 'Gladiator';

function leave(ws) {
  const r = ws.room && rooms.get(ws.room); if (!r) return;
  r.players.delete(ws.id); ws.room = null;
  if (!r.players.size) { rooms.delete(r.code); return; }
  if (r.host === ws.id) {
    if (r.started) { for (const p of r.players.values()) send(p.ws, { t: 'hostgone' }); rooms.delete(r.code); for (const p of r.players.values()) p.ws.room = null; return; }
    r.host = r.players.keys().next().value;
  }
  for (const p of r.players.values()) send(p.ws, { t: 'left', id: ws.id });
  broadcastRoom(r);
}

wss.on('connection', ws => {
  ws.id = 'p' + (nextId++); ws.alive = true;
  ws.on('pong', () => ws.alive = true);
  ws.on('message', buf => {
    let m; try { m = JSON.parse(buf); } catch (e) { return; }
    ws.alive = true;
    switch (m.t) {
      case 'ping': send(ws, { t: 'pong' }); break;
      case 'create': {
        leave(ws);
        const mode = m.mode === 'duel' ? 'duel' : 'survival';
        const r = { code: newCode(), mode, host: ws.id, players: new Map(), started: false };
        r.players.set(ws.id, { ws, name: clean(m.name), look: m.look });
        rooms.set(r.code, r); ws.room = r.code; broadcastRoom(r);
        break;
      }
      case 'join': {
        const r = rooms.get(String(m.code || '').toUpperCase());
        if (!r) return send(ws, { t: 'err', m: 'Room not found. Check the code.' });
        if (r.started) return send(ws, { t: 'err', m: 'That game already started.' });
        if (r.players.size >= (r.mode === 'duel' ? 2 : 4)) return send(ws, { t: 'err', m: 'Room is full.' });
        leave(ws);
        r.players.set(ws.id, { ws, name: clean(m.name), look: m.look });
        ws.room = r.code; broadcastRoom(r);
        break;
      }
      case 'start': {
        const r = rooms.get(ws.room); if (!r || r.host !== ws.id || r.started) return;
        if (r.mode === 'duel' && r.players.size < 2) return;
        r.started = true; broadcastRoom(r);
        for (const p of r.players.values()) send(p.ws, { t: 'start' });
        break;
      }
      case 'r': { // relay
        const r = rooms.get(ws.room); if (!r) return;
        const out = JSON.stringify({ t: 'm', from: ws.id, d: m.d });
        if (m.to === 'all') { for (const [id, p] of r.players) if (id !== ws.id && p.ws.readyState === 1) p.ws.send(out); }
        else { const id = m.to === 'host' ? r.host : m.to; const p = r.players.get(id); if (p && p.ws.readyState === 1) p.ws.send(out); }
        break;
      }
      case 'leave': leave(ws); break;
    }
  });
  ws.on('close', () => leave(ws));
});

setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (e) {} } }, 30000);
server.listen(PORT, () => console.log('Sandblade Arena server on :' + PORT));
