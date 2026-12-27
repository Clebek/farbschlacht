// Farbschlacht: Verbindung zwischen den Browsern. Zwei Wege mit gleicher Schnittstelle: PeerLink (WebRTC über PeerJS, ohne
// eigenen Server) und SocketLink (über den kleinen Server aus dem Ordner server/). Welcher gilt, entscheidet SERVER ganz unten.
// Ändert sich das Protokoll in net.js, PROTO hochzählen: Dann treffen sich nur Spieler mit derselben Fassung.
//
// PeerLink: Jeder ist direkt mit jedem verbunden. Der Raumcode ist eine zusätzliche Kennung, die "Tür": Wer sie hält, nennt
// Neuen die Anwesenden. Geht die Person, übernimmt jemand anderes die Tür. Schnittstelle siehe Kopf von net.js.
(function () {
'use strict';
const PROTO = 5, PRE = `farbschlacht-v${PROTO}-`, ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', MAX = 12;
const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), v => ABC[v % ABC.length]).join('');
const stock = (o, p) => { p.q = o ? o.q : []; if (p.data.h && typeof p.data.h === 'object') { p.q.push(p.data.h); if (p.q.length > 40) p.q.shift(); } return p; }; // Pakete der Leitung sammeln, bis net.js sie abholt
const wait = ms => new Promise(r => setTimeout(r, ms));

// Ausweichweg (TURN), wenn zwei Anschlüsse sich nicht direkt erreichen. Die in PeerJS voreingestellten Server gibt es nicht mehr.
// Open Relay von Metered veröffentlicht Server und Schlüssel für genau diese Nutzung, der Schlüssel ist kein Geheimnis:
// https://www.metered.ca/tools/openrelay/
const RELAY = { host: 'staticauth.openrelay.metered.ca', key: 'openrelayprojectsecret' };
const STUN = { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] };
async function iceServers(relay = RELAY) {
  try {
    const user = String(Math.floor(Date.now() / 1000) + 86400), t = new TextEncoder(), k = await crypto.subtle.importKey('raw', t.encode(relay.key), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const cred = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', k, t.encode(user))))), h = relay.host;
    return [STUN, { urls: relay.urls || [`turn:${h}:80`, `turn:${h}:443?transport=tcp`, `turns:${h}:443?transport=tcp`], username: user, credential: cred }];
  } catch (e) { return [STUN]; }
}
// Welche Wege kennt dieser Anschluss? Nur für die Fehlermeldung.
async function probe(config) {
  const seen = new Set(); let pc; try { pc = new RTCPeerConnection(config); pc.createDataChannel('x'); pc.onicecandidate = e => { if (e.candidate && e.candidate.type) seen.add(e.candidate.type); }; await pc.setLocalDescription(await pc.createOffer()); for (let i = 0; i < 40 && !seen.has('relay') && pc.iceGatheringState !== 'complete'; i++) await wait(200); } catch (e) {} if (pc) pc.close();
  return { stun: seen.has('srflx'), relay: seen.has('relay') };
}

class PeerLink {
  constructor(opts) { this.opts = opts || {}; this.id = ''; this.map = new Map(); this.conns = new Map(); this.tried = new Map(); this.sq = 0; this.last = null; this.closed = false; this.onstate = () => {}; }
  peers() { return this.map; }
  probe() { return probe(this.opts.config); }
  open(id) { // eine Kennung beim Vermittlungsdienst anmelden
    return new Promise((ok, no) => { const p = id ? new Peer(id, this.opts) : new Peer(this.opts), t = setTimeout(() => { p.destroy(); no({ type: 'timeout' }); }, 12000); p.on('open', () => { clearTimeout(t); ok(p); }); p.on('error', e => { if (!p.open) { clearTimeout(t); p.destroy(); no(e); } }); });
  }
  // create: Raum anlegen, falls es ihn nicht gibt
  async enter(code, create) {
    this.code = code; if (!this.opts.config) this.opts = { ...this.opts, config: { iceServers: await iceServers(this.opts.relay) } }; if (this.closed) return; if (!this.peer) { this.peer = await this.open(); if (this.closed) return this.peer.destroy(); this.id = this.peer.id; this.peer.on('connection', c => this.accept(c)); this.peer.on('disconnected', () => { if (!this.closed) setTimeout(() => { try { if (!this.closed && !this.peer.destroyed && this.peer.disconnected) this.peer.reconnect(); } catch (e) {} }, 2000); }); this.peer.on('error', e => { if (e.type === 'peer-unavailable') return; console.warn('Verbindung:', e.type); });
      this.timer = setInterval(() => this.care(), 1000); }
    for (let i = 0; i < 3 && !this.closed; i++) {
      const list = await this.knock(code); if (list) { if (list.length >= MAX) throw { type: 'full' }; list.forEach(id => this.connect(id)); if (!list.length || await this.reached()) return; throw { type: 'blocked' }; }
      if (!create) throw { type: 'nobody' }; if (await this.keep()) return; await wait(500);
    }
    throw { type: 'timeout' };
  }
  async reached() { for (let i = 0; i < 100; i++) { if (this.conns.size) return true; await wait(200); } return false; }
  knock(code) { // an der Tür fragen, wer da ist; null, wenn es den Raum nicht gibt
    return new Promise((ok, no) => {
      const c = this.peer.connect(PRE + code, { reliable: true, serialization: 'raw' }); const end = (f, v) => { clearTimeout(t); this.peer.off('error', bad); f(v); setTimeout(() => c.close(), 300); };
      const t = setTimeout(() => end(no, { type: 'blocked' }), 20000), bad = e => { if (e.type === 'peer-unavailable' && String(e.message).includes(PRE + code)) end(ok, null); else if (e.type === 'network' || e.type === 'server-error') end(no, e); };
      this.peer.on('error', bad); c.on('data', d => { try { const l = JSON.parse(d).list; end(ok, l.filter(x => typeof x === 'string' && x !== this.id).slice(0, MAX)); } catch (e) { end(no, { type: 'blocked' }); } });
    });
  }
  async keep() { // Tür übernehmen
    if (this.door || this.closed) return !!this.door; try { const d = await this.open(PRE + this.code); if (this.closed) { d.destroy(); return false; } this.door = d; d.on('connection', c => c.on('open', () => { c.send(JSON.stringify({ list: [this.id, ...this.conns.keys()] })); setTimeout(() => c.close(), 4000); })); d.on('disconnected', () => { setTimeout(() => { try { if (this.door === d && !d.destroyed && d.disconnected) d.reconnect(); } catch (e) {} }, 2000); }); d.on('error', e => { if (e.type === 'unavailable-id' || d.destroyed) { d.destroy(); if (this.door === d) this.door = null; } }); return true; } catch (e) { return false; }
  }
  connect(id) { if (id === this.id || this.conns.has(id) || this.closed || this.conns.size >= MAX + 2) return; const t = this.tried.get(id) || 0; if (Date.now() - t < 5000) return; this.tried.set(id, Date.now()); this.wire(this.peer.connect(id, { reliable: false, serialization: 'raw' })); }
  accept(c) { if (c.serialization !== 'raw' || this.conns.size >= MAX + 2) { c.close(); return; } this.wire(c); }
  wire(c) {
    const id = c.peer; c.on('open', () => { this.conns.set(id, c); if (this.last) this.to(c, this.last); this.onstate(); });
    c.on('data', d => { if (typeof d !== 'string' || d.length > 20000) return; let m; try { m = JSON.parse(d); } catch (e) { return; } if (!m || typeof m.s !== 'number' || !m.d || typeof m.d !== 'object') return; const o = this.map.get(id); if (o && m.s <= o.rx) return; this.map.set(id, stock(o, { data: m.d, at: performance.now(), rx: m.s, near: Array.isArray(m.o) ? m.o : [], door: !!m.t })); if (!o) this.onstate(); });
    const off = () => { if (this.conns.get(id) === c) { this.conns.delete(id); this.map.delete(id); this.onstate(); } }; c.on('close', off); c.on('error', off);
  }
  to(c, s) { try { if (c.open && c.dataChannel && c.dataChannel.bufferedAmount < 60000) c.send(s); } catch (e) {} }
  set(d) { this.last = JSON.stringify({ s: ++this.sq, d, t: this.door ? 1 : 0, o: this.sq % 20 === 0 ? [...this.conns.keys()] : undefined }); this.sent = performance.now(); for (const c of this.conns.values()) this.to(c, this.last); }
  care() { // einmal pro Sekunde: Stille Verbindungen aufräumen, Lücken schließen, Tür besetzen
    const now = performance.now(); if (this.last && now - this.sent > 900) { const m = JSON.parse(this.last); m.s = ++this.sq; this.last = JSON.stringify(m); for (const c of this.conns.values()) this.to(c, this.last); }
    for (const [id, p] of this.map) if (now - p.at > 10000) { const c = this.conns.get(id); this.conns.delete(id); this.map.delete(id); if (c) c.close(); this.onstate(); }
    for (const p of this.map.values()) for (const id of p.near) if (typeof id === 'string' && id > this.id) this.connect(id);
    const doors = [...this.map.values()].some(p => p.door), ids = [this.id, ...this.map.keys()].sort(); this.noDoor = this.door || doors ? 0 : (this.noDoor || 0) + 1;
    if (this.noDoor > 3 + 3 * ids.indexOf(this.id) && this.code && !this.busy) { this.busy = true; this.noDoor = 0; (this.map.size ? this.keep() : this.enter(this.code, true).catch(() => {})).finally(() => { this.busy = false; this.onstate(); }); }
  }
  close() { this.closed = true; clearInterval(this.timer); for (const c of this.conns.values()) c.close(); this.conns.clear(); this.map.clear(); if (this.door) this.door.destroy(); if (this.peer) this.peer.destroy(); }
}
// ---------- Weg über einen eigenen kleinen Server (Ordner server/): normale verschlüsselte Webverbindung, braucht kein WebRTC ----------
class SocketLink {
  constructor(server) { this.server = server.replace(/\/$/, ''); this.id = Array.from(crypto.getRandomValues(new Uint8Array(12)), v => (v % 36).toString(36)).join(''); this.map = new Map(); this.sq = 0; this.last = null; this.closed = false; this.onstate = () => {}; }
  peers() { return this.map; }
  open(create) {
    return new Promise((ok, no) => {
      const ws = new WebSocket(`${this.server}/raum/${this.code}?v=${PROTO}&id=${this.id}${create ? '&neu=1' : ''}`), t = setTimeout(() => { ws.close(); no({ type: 'server' }); }, 10000); let on = false;
      ws.onmessage = e => { const m = String(e.data), i = m.indexOf('|'), from = m.slice(0, i), d = m.slice(i + 1); if (from === '!da') { clearTimeout(t); on = true; this.ws = ws; if (this.closed) ws.close(); else if (this.last) ws.send(this.last); ok(); } else if (from === '!weg') { if (this.map.delete(d)) this.onstate(); } else this.take(from, d); };
      ws.onclose = e => { clearTimeout(t); if (!on) return no({ type: e.code === 4404 ? 'nobody' : e.code === 4429 ? 'full' : 'server' }); if (this.ws === ws) { this.ws = null; if (!this.closed && e.code !== 4409) this.again(); } };
    });
  }
  async enter(code, create) { this.code = code; await this.open(create); this.timer = setInterval(() => this.care(), 1000); }
  async again() { for (let i = 0; !this.closed && !this.ws; i++) { await wait(Math.min(8000, 400 * 2 ** i)); if (this.closed || this.ws) return; try { await this.open(true); } catch (e) {} } }
  take(id, d) { let m; try { m = JSON.parse(d); } catch (e) { return; } if (!m || typeof m.s !== 'number' || !m.d || typeof m.d !== 'object') return; const o = this.map.get(id); if (o && m.s <= o.rx) return; this.map.set(id, stock(o, { data: m.d, at: performance.now(), rx: m.s })); if (!o) this.onstate(); }
  send() { this.sent = performance.now(); const w = this.ws; if (w && w.readyState === 1 && w.bufferedAmount < 30000) w.send(this.last); }
  set(d) { this.last = JSON.stringify({ s: ++this.sq, d }); this.send(); }
  care() { const now = performance.now(); if (this.last && now - this.sent > 900) { const m = JSON.parse(this.last); m.s = ++this.sq; this.last = JSON.stringify(m); this.send(); } for (const [id, p] of this.map) if (now - p.at > 10000) { this.map.delete(id); this.onstate(); } }
  close() { this.closed = true; clearInterval(this.timer); this.map.clear(); if (this.ws) this.ws.close(1000); }
}
// Adresse des eigenen Servers (wss://…). Leer: Die Browser verbinden sich direkt über WebRTC.
const SERVER = 'wss://farbschlacht-server.farbschlacht-insel.workers.dev';
const makeLink = () => { const s = window.FS_SERVER || SERVER; return s ? new SocketLink(s) : new PeerLink(window.FS_PEER); };
window.PeerLink = PeerLink; window.Raum = { newCode, cleanCode, makeLink };
})();
