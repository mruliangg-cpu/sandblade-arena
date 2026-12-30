// Комнаты SHHHEIST: игроки соединяются по коду, сервер только пересылает пакеты
const http = require('http'), { WebSocketServer } = require('ws'), crypto = require('crypto');
const MAX_PLAYERS = 4, MAX_ROOMS = 150, MAX_MSG = 1 << 20, SLOW = 96 * 1024, ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rooms = new Map();
// таблица «ночи дня»: живёт в памяти, игра сама присылает свой рекорд заново
const boards = new Map();   // день -> Map(uid -> запись)
const dayOk = d => /^\d{4}-\d\d-\d\d$/.test(d) && Math.abs(Date.parse(d) - Date.now()) < 2.2 * 864e5;
const board = d => { let b = boards.get(d); if (!b) { boards.set(d, b = new Map()); for (const k of boards.keys()) if (!dayOk(k)) boards.delete(k); } return b; };
const top = (d, uid) => { const a = [...board(d)].sort((x, y) => y[1].score - x[1].score || x[1].at - y[1].at); return JSON.stringify({ top: a.slice(0, 20).map(([u, v]) => ({ name: v.name, skin: v.skin, score: v.score, me: u === uid })), rank: a.findIndex(x => x[0] === uid) + 1, total: a.length }); };
const hits = new Map(); setInterval(() => hits.clear(), 60000).unref();
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), json = t => { r.setHeader('content-type', 'application/json; charset=utf-8'); r.end(t); };
  if (u.pathname === '/board' || u.pathname === '/score') {
    r.setHeader('access-control-allow-origin', '*'); r.setHeader('access-control-allow-headers', 'content-type'); r.setHeader('cache-control', 'no-store');
    const ip = String(q.headers['x-forwarded-for'] || q.socket.remoteAddress).split(',')[0], n = (hits.get(ip) || 0) + 1; hits.set(ip, n); if (n > 60) { r.statusCode = 429; return r.end(); }
    if (q.method === 'OPTIONS') return r.end();
    if (u.pathname === '/board') { const d = u.searchParams.get('day') || ''; if (!dayOk(d)) { r.statusCode = 400; return r.end(); } return json(top(d, '')); }
    if (q.method !== 'POST') { r.statusCode = 405; return r.end(); }
    let b = ''; q.on('data', c => { b += c; if (b.length > 2000) q.destroy(); });
    q.on('end', () => {
      let m; try { m = JSON.parse(b); } catch { r.statusCode = 400; return r.end(); }
      const sc = Math.round(Number(m && m.score)); if (!m || !dayOk(m.day) || !/^[0-9a-f]{12,32}$/.test(m.uid) || !(sc > 0 && sc < 20000)) { r.statusCode = 400; return r.end(); }
      const t = board(m.day), old = t.get(m.uid), name = String(m.name || '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 14) || '???';
      if (old || t.size < 5000) t.set(m.uid, { name, skin: String(m.skin || '').replace(/[^a-z0-9_]/g, '').slice(0, 20), score: Math.max(sc, old ? old.score : 0), at: old && old.score >= sc ? old.at : Date.now() });
      json(top(m.day, m.uid));
    });
    return;
  }
  r.setHeader('content-type', 'text/plain; charset=utf-8'); r.setHeader('cache-control', 'no-store'); r.setHeader('access-control-allow-origin', '*');
  if (q.url === '/health' || q.url === '/') { let n = 0; rooms.forEach(x => n += x.p.size); r.end('SHHHEIST ok rooms=' + rooms.size + ' players=' + n); }
  else { r.statusCode = 404; r.end('нет такой страницы'); }
});
const wss = new WebSocketServer({ server: srv, maxPayload: MAX_MSG, perMessageDeflate: false });
const say = (s, o) => { if (s.readyState === 1) s.send(JSON.stringify(o)); };
const bye = (s, why) => { say(s, { t: 'err', why }); s.close(4000, why); };
function newCode() { for (;;) { let c = ''; for (const b of crypto.randomBytes(4)) c += ABC[b % ABC.length]; if (!rooms.has(c)) return c; } }
wss.on('connection', (s, q) => {
  s.alive = true; s.on('pong', () => s.alive = true); s.on('error', () => {});
  const u = new URL(q.url, 'http://x').searchParams, v = (u.get('v') || '').slice(0, 8); let room, id, code;
  if (u.get('host')) {
    if (rooms.size >= MAX_ROOMS) return bye(s, 'busy');
    code = newCode(); id = 1; room = { v, p: new Map() }; rooms.set(code, room);
  } else {
    code = (u.get('join') || '').toUpperCase().slice(0, 8); room = rooms.get(code); id = Number(u.get('id'));
    if (!room) return bye(s, 'noroom');
    if (room.v !== v) return bye(s, 'old');
    if (room.p.size >= MAX_PLAYERS) return bye(s, 'full');
    if (!Number.isInteger(id) || id < 2 || id > 0x7fffffff || room.p.has(id)) return bye(s, 'id');
  }
  const others = [...room.p.keys()]; room.p.set(id, s); say(s, { t: 'in', code, id, peers: others });
  for (const o of others) say(room.p.get(o), { t: 'peer', id });
  let bytes = 0, since = Date.now();
  s.on('message', (d, bin) => {
    s.alive = true;
    const now = Date.now(); if (now - since > 10000) { since = now; bytes = 0; } bytes += d.length; if (bytes > 6e6) return bye(s, 'flood');
    if (!bin) { let m; try { m = JSON.parse(d); } catch { return; } if (m && m.t === 'kick' && id === 1 && m.id !== 1) { const k = room.p.get(m.id); if (k) bye(k, m.why === 'playing' ? 'playing' : 'full'); } return; }
    // кадр: много пакетов подряд [кому i32][вид u8][длина u32][данные]
    const out = new Map(); let i = 0;
    while (i + 9 <= d.length) {
      const to = d.readInt32LE(i), mode = d[i + 4], len = d.readUInt32LE(i + 5), end = i + 9 + len; if (end > d.length) return bye(s, 'bad');
      const h = Buffer.allocUnsafe(9); h.writeInt32LE(id, 0); h[4] = mode; h.writeUInt32LE(len, 5); const body = d.subarray(i + 9, end); i = end;
      for (const [k, w] of room.p) {
        if (k === id || !(to === 0 || to === k || (to < 0 && k !== -to))) continue;
        if (mode !== 2 && w.bufferedAmount > SLOW) continue;      // у кого медленный интернет, старые позиции пропускаем
        let a = out.get(w); if (!a) out.set(w, a = []); a.push(h, body);
      }
    }
    for (const [w, a] of out) if (w.readyState === 1) w.send(Buffer.concat(a));
  });
  s.on('close', () => {
    if (room.p.get(id) !== s) return; room.p.delete(id);
    if (id === 1) { rooms.delete(code); for (const w of room.p.values()) bye(w, 'closed'); }
    else for (const w of room.p.values()) say(w, { t: 'left', id });
  });
});
setInterval(() => wss.clients.forEach(s => { if (!s.alive) return s.terminate(); s.alive = false; s.ping(); }), 20000);
process.on('SIGTERM', () => { wss.clients.forEach(s => bye(s, 'restart')); srv.close(); setTimeout(() => process.exit(0), 1500); });
srv.listen(process.env.PORT || 8787, '0.0.0.0', () => console.log('SHHHEIST relay: порт', srv.address().port));
