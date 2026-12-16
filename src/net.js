// WebSocket client for the Sandblade relay server (hosted on Render)
import { SERVER_URL } from './data.js';

export const Net = {
  ws: null, id: null, host: null, room: null, mode: null, players: [], handlers: {}, connected: false,
  url() {
    let base = SERVER_URL;
    // when the game is served by the server itself (browser version), use same origin
    if (location.protocol.startsWith('http') && location.hostname.endsWith('onrender.com')) base = location.origin;
    const qs = new URLSearchParams(location.search).get('server'); if (qs) base = qs;
    return base.replace(/^http/, 'ws') + '/ws';
  },
  wake() { try { fetch(this.url().replace(/^ws/, 'http').replace(/\/ws$/, '') + '/health', { mode: 'no-cors' }).catch(() => {}); } catch (e) {} },
  connect() {
    return new Promise((res, rej) => {
      if (this.ws && this.ws.readyState === 1) return res();
      let done = false;
      const ws = this.ws = new WebSocket(this.url());
      const to = setTimeout(() => { if (!done) { done = true; try { ws.close(); } catch (e) {} rej(new Error('Server is waking up — try again in a few seconds')); } }, 25000);
      ws.onopen = () => { done = true; clearTimeout(to); this.connected = true; res(); };
      ws.onerror = () => { if (!done) { done = true; clearTimeout(to); rej(new Error('Cannot reach the server')); } };
      ws.onclose = () => { this.connected = false; this.emit('closed', {}); };
      ws.onmessage = ev => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.t === 'room') { this.id = m.you; this.host = m.host; this.room = m.code; this.mode = m.mode; this.players = m.players; }
        this.emit(m.t, m);
      };
      this._ping = setInterval(() => this.raw({ t: 'ping' }), 15000);
    });
  },
  on(t, f) { this.handlers[t] = f; },
  emit(t, m) { const f = this.handlers[t]; if (f) f(m); },
  raw(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); },
  create(mode, name, look) { this.raw({ t: 'create', mode, name, look }); },
  join(code, name, look) { this.raw({ t: 'join', code: code.toUpperCase().trim(), name, look }); },
  start() { this.raw({ t: 'start' }); },
  send(to, d) { this.raw({ t: 'r', to, d }); },
  get isHost() { return this.id && this.id === this.host; },
  leave() {
    this.raw({ t: 'leave' });
    clearInterval(this._ping);
    try { this.ws && this.ws.close(); } catch (e) {}
    this.ws = null; this.room = null; this.id = null; this.host = null; this.players = [];
  },
};
