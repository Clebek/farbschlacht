// Farbschlacht: gemeinsamer Spielstand für mehrere Browser. Ohne Grafik, in Node testbar.
//
// Ein Mitspieler leitet die Partie ("host") und rechnet alle Regeln. Die anderen steuern ihre eigene Schnecke
// sofort selbst, schicken die gekrochenen Punkte und bekommen Positionen, Punktestand und geänderte Farbfelder zurück.
// Weil jeder die ganze Stadt kennt, kann jederzeit ein anderer die Leitung übernehmen.
//
// Die Verbindung selbst steckt in einem austauschbaren "link":
//   link.id            eigene Kennung (Zeichenkette)
//   link.peers()       Map: Kennung -> { data, at, rx, q }   letzter Stand der anderen, Empfangszeit in ms, Zähler;
//                      q: alle seit dem letzten Abholen eingetroffenen Pakete der Leitung (kommen nach einer Stockung gebündelt)
//   link.set(data)     eigenen Stand an alle schicken; einzelne Sendungen dürfen verloren gehen
(function (root) {
'use strict';
const Karten = root.Karten, { Game, ROLES, PHASES, NT, ALL, S, SS } = root.Sim, RK = Object.keys(ROLES);
const MODES = ['idle', 'go', 'home', 'rescue', 'stuck', 'port', 'cut', 'wait', 'flee'];
const SEND = 0.05, CHUNK = 1500, STEP = 0.22, BLOCK = 32, HASHES = 12, LOST = 2.5;

// ---------- Farbfelder verdichten: Bereichscoder, der jeden Messpunkt aus seinen Nachbarn vorhersagt ----------
const NCTX = 8 + 4 + 40 + 16 + 256 + 1, MORE = NCTX - 1, cells = new Uint16Array(SS);
class Enc {
  constructor() { this.b = []; this.low = 0; this.rng = 0xffffffff; this.cache = 0; this.n = 1; this.p = new Uint16Array(NCTX).fill(1024); }
  shift() { if (this.low < 0xff000000 || this.low > 0xffffffff) { const c = this.low > 0xffffffff ? 1 : 0; let x = this.cache; do { this.b.push(x + c & 255); x = 255; } while (--this.n); this.cache = this.low >>> 24 & 255; } this.n++; this.low = (this.low & 0x00ffffff) * 256; }
  bit(c, v) { const q = (this.rng >>> 11) * this.p[c]; if (!v) { this.rng = q; this.p[c] += 2048 - this.p[c] >> 4; } else { this.low += q; this.rng = this.rng - q >>> 0; this.p[c] -= this.p[c] >> 4; } while (this.rng < 0x1000000) { this.rng = this.rng * 256 >>> 0; this.shift(); } }
  raw(v, n) { while (n--) { this.rng >>>= 1; if (v >> n & 1) this.low += this.rng; while (this.rng < 0x1000000) { this.rng = this.rng * 256 >>> 0; this.shift(); } } }
  end() { for (let i = 0; i < 5; i++) this.shift(); return Uint8Array.from(this.b); }
}
class Dec {
  constructor(b) { this.b = b; this.i = 1; this.rng = 0xffffffff; this.code = 0; this.p = new Uint16Array(NCTX).fill(1024); for (let i = 0; i < 4; i++) this.next(); }
  next() { this.code = (this.code * 256 + (this.b[this.i++] || 0)) % 4294967296; }
  bit(c) { const q = (this.rng >>> 11) * this.p[c]; let v; if (this.code < q) { this.rng = q; this.p[c] += 2048 - this.p[c] >> 4; v = 0; } else { this.code -= q; this.rng = this.rng - q >>> 0; this.p[c] -= this.p[c] >> 4; v = 1; } while (this.rng < 0x1000000) { this.rng = this.rng * 256 >>> 0; this.next(); } return v; }
  raw(n) { let v = 0; while (n--) { this.rng >>>= 1; let b = 0; if (this.code >= this.rng) { this.code -= this.rng; b = 1; } v = v * 2 + b; while (this.rng < 0x1000000) { this.rng = this.rng * 256 >>> 0; this.next(); } } return v; }
}
// Messpunkt als Zahl: Team (3 Bit), Stärke (2 Bit), Deckung (4 Bit)
const quant = (g, q) => { const a = g.amt[q] >> 4; return a ? (g.own[q] + 1) << 6 | (g.lev[q] & 3) << 4 | a : 0; };
function tile(c, D, x) { // x: Werte zum Schreiben oder null zum Lesen
  for (let i = 0; i < SS; i++) {
    const X = i % S, L = X ? cells[i - 1] : i ? cells[i - S] : 0, U = i >= S ? cells[i - S] : L, Q = X && i >= S ? cells[i - S - 1] : U, k = (L === U ? 0 : 1) + (Q === U ? 0 : 2) + (X ? 0 : 4);
    const b = (ctx, v) => D ? c.bit(ctx) : (c.bit(ctx, v), v); let v = x ? x[i] : 0;
    if (b(k, v === L ? 1 : 0)) { cells[i] = L; continue; }
    if (L !== U && b(8 + (Q === L ? 1 : 0), v === U ? 1 : 0)) { cells[i] = U; continue; }
    const tree = (base, n, val) => { let m = 1; for (let j = n - 1; j >= 0; j--) m = m * 2 + b(base + m, val >> j & 1); return m - (1 << n); };
    const o = tree(12 + (L >> 6) * 8, 3, v >> 6); if (!o) { cells[i] = 0; continue; }
    const l = tree(52 + (L >> 4 & 3) * 4, 2, v >> 4 & 3), a = tree(68 + (L & 15) * 16, 4, v & 15); cells[i] = o << 6 | l << 4 | a;
  }
}
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }, unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function packTiles(g, src, max) { // nimmt Felder aus den Mengen in src, bis max Bytes erreicht sind
  const e = new Enc(), out = [], x = new Uint16Array(SS);
  for (const set of src) for (const f of set) { if (e.b.length >= max) break; set.delete(f); if (out.includes(f)) continue; out.push(f); e.bit(MORE, 1); e.raw(f, 15); for (let i = 0; i < SS; i++) x[i] = quant(g, f * SS + i); tile(e, false, x); }
  e.bit(MORE, 0); return [b64(e.end()), out];
}
function readTiles(g, d, use) { const c = new Dec(unb64(d)); for (let n = 0; n < 600 && c.bit(MORE); n++) { const f = c.raw(15); tile(c, true, null); if (f < g.W.nF) use(f, cells); } }
function applyTile(g, f, c) { for (let i = 0, q = f * SS; i < SS; i++, q++) { const v = c[i]; if (v !== quant(g, q)) g.put(q, f, v ? (v >> 6) - 1 : -1, v ? (v & 15) * 17 : 0, v >> 4 & 3); } }
function hashBlock(g, b) { let h = 2166136261; const e = Math.min(g.W.nF, (b + 1) * BLOCK) * SS; for (let q = b * BLOCK * SS; q < e; q++) h = Math.imul(h ^ quant(g, q), 16777619); return (h ^ h >>> 16) & 0xffff; }

const cleanName = n => String(n || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14);
const num = (v, a, b, d) => typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d;
const cleanRules = r => ({ teamSize: Math.round(num(r && r.teamSize, 2, 4, 3)), tank: num(r && r.tank, 20, 200, 40), speed: num(r && r.speed, 3, 8, 5), enemySpeed: num(r && r.enemySpeed, 0.5, 1.3, 0.95), time: num(r && r.time, 0.1, 2, 1), need: num(r && r.need, 0.5, 10, 1), map: Karten.get(r && r.map).id, over: [0, 1, 2, 3].map(i => i ? num(r && r.over && r.over[i], 1, 25, i * 3) : 0) });
const R2 = v => Math.round(v * 100) / 100;

class Match {
  // me: { name, team, role }; clock liefert ms
  constructor(link, me, clock) {
    this.link = link; this.me = me; this.now = clock || (() => performance.now()); this.game = null; this.role = null; this.visible = true; this.maxE = 0; this.seen = new Map();
    this.sendT = 0; this.acc = 0; this.stats = { tx: 0, bytes: 0, repair: 0, warp: 0, paint: 0 }; this.on = { seat() {}, role() {} }; this.farewell = null; this.mapN = 0;
  }
  get id() { return this.link.id; }
  // ---------- Lobby ----------
  players() { // alle im Raum, man selbst zuerst
    const out = [{ id: this.id, me: true, name: cleanName(this.me.name) || 'Du', team: this.me.team, role: this.me.role, away: !this.visible, playing: !!this.game, rtt: 0 }];
    for (const [id, p] of this.link.peers()) { const d = p.data; if (!d) continue; const w = Array.isArray(d.w) ? d.w : []; out.push({ id, me: false, name: cleanName(d.n) || 'Gast', team: ALL.includes(w[0]) ? w[0] : 0, role: ROLES[w[1]] ? w[1] : 'all', away: !d.v || this.now() - p.at > 3000, playing: !!d.j }); }
    return out;
  }
  // Im Raum gilt für alle dieselbe Karte: die zuletzt gewählte (mapN zählt die Wahlen)
  pickMap(id) { this.me.map = id; this.mapN++; }
  agreeMap() { // übernimmt, was andere später gewählt haben; true, wenn sich etwas geändert hat
    const at = id => Karten.LIST.findIndex(k => k.id === id), old = this.me.map;
    for (const [, p] of this.link.peers()) { const k = p.data && p.data.k; if (!Array.isArray(k) || !Karten.own(k[0]) || !Number.isInteger(k[1]) || k[1] < 0 || k[1] > 1e9) continue; if (k[1] > this.mapN || (k[1] === this.mapN && at(k[0]) > at(this.me.map))) { this.me.map = k[0]; this.mapN = k[1]; } }
    return this.me.map !== old;
  }
  running() { // laufende Partie im Raum, in die man einsteigen kann
    let best = null; for (const [id, p] of this.link.peers()) { const h = p.data && p.data.h; if (!h || h.y || !p.data.v || typeof h.g !== 'number' || typeof h.e !== 'number' || (h.S && h.S.o)) continue;
      const s = this.seen.get(id); if (!s || s.k !== h.k || s.g !== h.g) this.seen.set(id, { k: h.k, g: h.g, at: this.now() }); if (this.now() - this.seen.get(id).at > 3000) continue; if (!best || h.e > best.h.e || (h.e === best.h.e && id < best.id)) best = { id, h }; }
    return best;
  }
  // ---------- Partie beginnen, einsteigen, verlassen ----------
  create(rules, run) { this.rules = cleanRules(rules); this.run = run; this.game = new Game({ seed: 7, run, team: -1, rules: this.rules }); for (const s of this.game.snails) { s.peer = ''; s.w = 0; s.ack = 0; s.bot = s.name; } this.lastE = 0; this.fresh = true; this.host = null; this.pk = null; this.lastN = null; this.t0 = this.now(); this.wire(); }
  start(rules) {
    this.farewell = null; for (const [, p] of this.link.peers()) if (p.data && p.data.h) this.maxE = Math.max(this.maxE, +p.data.h.e || 0);
    this.g = 1 + (Math.random() * 1e9 | 0); this.create(rules, Date.now() % 1e6); this.lead(this.maxE + 1); this.seats(); return this.game;
  }
  join(r) { this.farewell = null; this.g = r.h.g; this.create(r.h.R, num(r.h.r, 0, 1e6, 0)); this.game.net = null; this.follow(r.id, r.h.e); return this.game; }
  leave() {
    if (this.role === 'host' && !this.game.over) { const y = this.heir(); if (y) { this.host.y = y; this.farewell = { h: this.packet(), until: this.now() + 3000 }; } }
    this.game = null; this.role = null; this.push(true);
  }
  hide(on) { // Fenster im Hintergrund: Leitung abgeben, der Computer übernimmt die Schnecke
    this.visible = !on; if (this.role === 'host') this.host.y = on && !this.game.over ? this.heir() : null; if (!on) this.lastPk = this.now(); this.push(true);
  }
  heir() { const c = []; for (const [id, p] of this.link.peers()) if (p.data && p.data.v && p.data.j === this.g && this.now() - p.at < 1500) c.push(id); return c.sort()[0] || null; }
  wire() { // die eigene Schnecke merkt sich ihre Punkte
    this.mine = []; this.sq = 0; this.seg = { d: 0, c: 0, cut: 0 }; this.act = [0, 0]; this.warpW = -1; this.snail = null;
  }
  claim(s) { // eigene Schnecke festlegen
    const G = this.game, old = this.snail; if (old === s) return; if (old) old.track = null; this.snail = G.human = s; if (s) { s.human = true; s.drive = null; } if (old) this.on.seat(old); if (s) this.on.seat(s);
  }

  // ---------- Leitung ----------
  lead(e) {
    const G = this.game; this.role = 'host'; this.e = this.maxE = e; this.host = { k: this.pk ? this.pk.k + 1000 : 1, n: (this.lastN || 0) + 1000, log: new Map(), hb: 0, ev: [], id: (this.lastE || 0) + 100, seen: new Map(), fix: new Set(), fixAt: new Map(), y: null };
    G.net = new Set(); if (this.snail) this.snail.track = null; this.mine = [];
    for (const s of G.snails) { s.inq = s.ack; s.q = []; s.credit = 0; if (s.peer === this.id) { s.human = true; s.drive = null; } else if (s.peer) this.remote(s); else G.toAI(s); }
    this.on.role('host');
  }
  remote(s) { s.human = true; s.q = []; s.inq = s.ack; s.credit = 0; s.path = null; s.wish = null; s.mode = 'idle'; s.drive = dt => this.drive(s, dt); }
  warp(s) { s.w++; s.q = []; s.inq = s.ack; }
  drive(s, dt) { // eingegangene Punkte einer Mitspielerin gleichmäßig abarbeiten
    if (s.gull) { s.q = []; s.inq = s.ack; s.moving = false; return; }
    const G = this.game; s.idle = (s.idle || 0) + dt; s.credit = Math.min(s.credit + Math.max(dt * 26, s.q.length * dt * 8), 6);
    while (s.credit >= 1 && s.q.length) {
      s.credit--; const [sq, f, u, v, fl] = s.q.shift(), T = root.Sim.TANG[G.W.dir[f]], a = root.Sim.DIRS[T[0]], b = root.Sim.DIRS[T[2]], p = [0, 1, 2].map(i => G.W.c[f * 3 + i] + a[i] * u + b[i] * v);
      const o = G.W.base[f] === s.team ? s.team : G.at(f, p), far = Math.hypot(p[0] - s.p[0], p[1] - s.p[1], p[2] - s.p[2]) > 1.2; s.port = 0;
      if (G.W.base[f] === s.team) s.debt = 0; else if (o < 0 && s.tank < 0.25 && !((s.debt || 0) >= 2)) { s.tank += 0.5; s.debt = (s.debt || 0) + 0.5; } // kleiner Vorschuss, falls der andere Rechner minimal anders gezählt hat
      if (far || !G.open(s, f) || (G.heat && o !== s.team) || (o >= 0 && o !== s.team && s.tank <= 0.05) || (o < 0 && s.tank <= 0.001 && !G.hugs(f, p, s.team, 0.3))) { s.ack = sq; for (const [, x] of [[0, f], ...s.q]) for (let n = G.near4(x, 1, G.W.c[x * 3], G.W.c[x * 3 + 1], G.W.c[x * 3 + 2]); n--;) G.net.add(G.bf[n]); this.warp(s); this.stats.warp++; break; }
      s.face = f; s.p = p; s.thick = !!(fl & 1); s.cutting = !!(fl & 2) && s.tank > 0.05; s.skip = !!(fl & 4); G.brush(s); s.ack = sq; s.idle = 0;
    }
    if (!s.q.length) s.credit = Math.min(s.credit, 1); s.moving = s.idle < 0.12;
  }
  seats() {
    const G = this.game, P = this.link.peers(), live = id => { const p = P.get(id); return p && p.data && p.data.j === this.g ? p : null; };
    for (const s of G.snails) if (s.peer && s.peer !== this.id) {
      const p = live(s.peer); if (!p) { this.free(s); continue; }
      const here = p.data.v && this.now() - p.at < 1500; if (here && !s.human) { this.remote(s); this.warp(s); } else if (!here && s.human) { s.drive = null; G.toAI(s); }
    }
    const seat = (id, w) => {
      if (G.snails.some(s => s.peer === id)) return; const t = ALL.includes(w[0]) ? w[0] : 0, role = ROLES[w[1]] ? w[1] : 'all', n = k => G.snails.filter(s => s.team === k && s.peer).length;
      const free = G.snails.filter(s => !s.peer); if (!free.length) return; const order = [t, ...ALL.filter(k => k !== t).sort((a, b) => n(a) - n(b))], tm = order.find(k => free.some(s => s.team === k)), c = free.filter(s => s.team === tm), s = c.find(x => x.role === role) || c[0];
      s.peer = id; s.distress = false; s.port = 0; if (s.role !== role) { G.setRole(s, role); } if (id === this.id) { G.toAI(s); this.claim(s); } else { this.remote(s); this.on.seat(s); } this.warp(s);
    };
    if (this.me && !this.watch) seat(this.id, [this.me.team, this.me.role]);
    for (const [id, p] of P) if (p.data && p.data.j === this.g && p.data.v) seat(id, Array.isArray(p.data.w) ? p.data.w : []);
  }
  free(s) { s.peer = ''; s.drive = null; this.game.toAI(s); s.w++; s.name = s.bot; this.on.seat(s); }
  hear() { // Eingaben der anderen
    const G = this.game, H = this.host, nF = G.W.nF;
    for (const [id, p] of this.link.peers()) {
      const d = p.data; if (!d || d.j !== this.g || H.seen.get(id) === p.rx) continue; H.seen.set(id, p.rx);
      if (Array.isArray(d.m)) for (const n of d.m.slice(0, 40)) { const l = H.log.get(n); if (l) { l.forEach(f => H.fix.add(f)); H.log.delete(n); } }
      if (Array.isArray(d.q)) for (const b of d.q.slice(0, 60)) { if (!(b >= 0 && b * BLOCK < nF) || b % 1 || G.t - (H.fixAt.get(b) ?? -9) < 1.2) continue; H.fixAt.set(b, G.t); this.stats.repair++; for (let f = b * BLOCK; f < Math.min(nF, (b + 1) * BLOCK); f++) H.fix.add(f); }
      if (Array.isArray(d.f)) (H.film ??= new Map()).set(id, d.f); // Anfrage nach dem Anfang des Zeitraffers
      const s = G.snails.find(x => x.peer === id), i = d.i; if (!s || !s.human || !i || typeof i !== 'object') continue;
      if (Array.isArray(i.a)) { if (!s.acts) s.acts = i.a.slice(); if (i.a[0] > s.acts[0]) G.callHelp(s); if (i.a[1] > s.acts[1]) { if (s.gull) {} else if (s.port > 0) s.port = 0; else G.startPort(s); } s.acts = i.a.slice(); }
      s.act = !!(i.f & 1); if (i.w !== s.w || !Array.isArray(i.p) || !(i.n >= 0)) continue;
      if (Array.isArray(i.h) && i.h.length === 3 && i.h.every(v => Math.abs(v) <= 100)) s.h = i.h.map(v => v / 100);
      const n = i.p.length / 4 | 0; for (let j = 0; j < n; j++) { const sq = i.n - n + 1 + j, [f, u, v, fl] = i.p.slice(j * 4, j * 4 + 4); if (sq <= s.inq || !Number.isInteger(f) || f < 0 || f >= nF || !(Math.abs(u) <= 500) || !(Math.abs(v) <= 500)) continue; s.inq = sq; if (s.q.length < 200) s.q.push([sq, f, u / 1000, v / 1000, fl | 0]); }
    }
  }
  collect() { // wichtige Ereignisse für die anderen merken
    const G = this.game, H = this.host, si = s => G.snails.indexOf(s); for (const e of G.events) {
      if (e.sent) continue; e.sent = true; let d = null;
      if (e.type === 'score') d = [e.team, e.v, e.why, e.at ? [R2(e.at.x), R2(e.at.y), R2(e.at.z)] : 0]; if (e.type === 'done') d = [e.g.id, e.g.owner]; if (e.type === 'phase' || e.type === 'soon') d = [PHASES.indexOf(e.phase)]; if (e.type === 'result') d = [e.ok ? 1 : 0, e.text];
      if (e.type === 'distress' || e.type === 'ported' || e.type === 'swept') d = [si(e.s)]; if (e.type === 'ported' && e.s.peer && e.s.peer !== this.id) this.warp(e.s); if (e.type === 'rescued') d = [si(e.s), si(e.m)]; if (e.type === 'burst') d = [e.g.id, e.team, e.r, e.l, R2(e.g.x), R2(e.g.y), R2(e.g.z)]; if (e.type === 'over') d = [];
      if (d) H.ev.push([++H.id, G.t, e.type, ...d]);
    }
  }
  packet() {
    const G = this.game, H = this.host, nB = Math.ceil(G.W.nF / BLOCK), hs = [H.hb]; while (H.ev.length && (H.ev[0][1] < G.t - 1.5 && !G.over || H.ev.length > 14)) H.ev.shift();
    for (let i = 0; i < HASHES; i++) { const b = (H.hb + i) % nB; hs.push(G.t - G.chg[b] < 1.2 ? -1 : hashBlock(G, b)); } H.hb = (H.hb + HASHES) % nB;
    const all = [...G.net], [d, fs] = packTiles(G, [G.net, H.fix], CHUNK); this.stats.paint = all.length; const pk = { g: this.g, e: this.e, k: ++H.k, r: this.run, R: this.rules, t: R2(G.t * 1000) / 1000, hs, y: H.y || undefined };
    if (fs.length) { H.log.set(++H.n, fs); H.log.delete(H.n - 200); pk.d = d; } pk.n = H.n;
    pk.S = { p: G.pi, l: R2(G.left), u: R2(G.dur), o: G.over ? 1 : 0, L: G.lightOk ? 1 : 0, c: G.score, x: G.stats.coop, y: G.stats.rescue, z: Math.round(G.stats.washed), T: G.over ? G.total : 0,
      s: G.snails.map(s => { const [u, v] = G.W.uv(s.face, s.p); return [s.face, Math.round(u * 500), Math.round(v * 500), ...s.h.map(x => Math.round(x * 50)), Math.round(s.tank * 10), (s.moving ? 1 : 0) | (s.distress ? 2 : 0) | (s.human ? 4 : 0) | (s.thick ? 8 : 0) | s.giving << 4 | (s.lk ? 64 : 0) | (s.slow > 0 ? 128 : 0) | (s.gull ? 256 : 0), R2(s.port), RK.indexOf(s.role), MODES.indexOf(s.mode), s.mate ? G.snails.indexOf(s.mate) : -1, s.w, s.ack, s.peer]; }),
      a: G.W.goals.map(g => [...g.amt.map(v => Math.round(v * 10)), g.owner, g.done ? 1 : 0, ...(g.type === 'bomb' ? [g.face] : [])]) };
    pk.E = H.ev.map(e => [e[0], R2(e[1]), ...e.slice(2)]);
    if (G.film && H.film && H.film.size) { const [id, q] = H.film.entries().next().value; H.film.delete(id); pk.f = G.film.serve(q[0], q[1], this.now()); } return pk;
  }

  // ---------- Mitspielen ----------
  follow(id, e) { const same = this.hostId === id && this.role === 'client'; this.role = 'client'; this.hostId = id; this.e = e; this.maxE = Math.max(this.maxE, e); if (same) return; if (this.host) { this.lastE = this.host.id; this.host = null; } this.buf = []; this.off = null; this.jit = 0.03; this.rt = null; this.lastPk = this.now(); this.gotK = -1; this.lastN = null; this.want = new Map(); this.miss = []; const G = this.game; G.net = null;
    for (const s of G.snails) { s.drive = null; if (s !== this.snail) s.wish = null; } this.warpW = -1; this.on.role('client'); }
  pick() { // wer leitet gerade? Höchste Nummer gewinnt, bei Gleichstand die kleinere Kennung
    let b = this.role === 'host' ? { id: this.id, e: this.e } : null;
    for (const [id, p] of this.link.peers()) { const h = p.data && p.data.h; if (!h || typeof h.e !== 'number' || typeof h.g !== 'number') continue; this.maxE = Math.max(this.maxE, h.e); if (h.y && h.y !== id && this.role === 'host') continue; if (!b || h.e > b.e || (h.e === b.e && id < b.id)) b = { id, e: h.e, h, p }; }
    return b;
  }
  receive() {
    const b = this.pick(), G0 = this.game; if (!b) return;
    if (b.id === this.id) return; const h = b.h;
    if (h.g !== this.g) { if (this.role === 'host' || b.e > this.e) { if (G0.over || h.y) return; this.moved = b; } return; } // andere Partie hat gewonnen
    if (this.role === 'host' && G0.over) return;
    if (this.role !== 'client' || this.hostId !== b.id) this.follow(b.id, b.e);
    this.e = b.e; const q = b.p.q; if (q) { for (const x of q) if (x !== h && x.g === h.g && x.e === h.e) this.intake(x); q.length = 0; } this.intake(h);
  }
  intake(h) { // ein Paket der Leitung einordnen
    if (h.k <= this.gotK) return; const first = this.gotK < 0; this.gotK = h.k; this.pk = h; const G = this.game, now = this.now(); this.lastPk = now;
    try {
      const d = now / 1000 - h.t; if (this.off === null) this.off = d; this.jit = Math.max(this.jit * 0.998, Math.min(0.35, d - this.off)); // so viel Vorrat, dass die letzten Stockungen unsichtbar geblieben wären; sinkt über etwa 20 Sekunden wieder
      if (d < this.off) this.off = d; else this.off += (d - this.off) * 0.02;
      if (this.lastN !== null) for (let n = Math.max(this.lastN + 1, h.n - 20); n < h.n; n++) this.miss.push([n, 6]); if (this.lastN === null || h.n >= this.lastN) { if (h.d && this.lastN !== null && h.n === this.lastN) h.d = null; this.lastN = h.n; }
      this.buf.push(h); if (this.buf.length > 60) this.buf.shift(); if (first) this.lastE = this.lastE && this.lastE > 0 && !this.fresh ? this.lastE : (h.E.length ? h.E[h.E.length - 1][0] : 0);
      this.fresh = false; const nB = Math.ceil(G.W.nF / BLOCK), t = G.t; for (let i = 1; i < h.hs.length; i++) { const k = (h.hs[0] + i - 1) % nB; if (h.hs[i] < 0) continue; if (t - G.chg[k] < 0.8) continue; if (hashBlock(G, k) === h.hs[i]) this.want.delete(k); else this.want.set(k, now); }
      if (h.f && G.film) G.film.receive(h.f);
      this.own(h);
    } catch (e) { if (!this.warned) { this.warned = true; console.warn('Paket verworfen', e); } }
  }
  own(h) { // Bestätigungen für die eigene Schnecke sofort übernehmen
    const G = this.game, i = h.S.s.findIndex(a => a[14] === this.id), s = i < 0 ? null : G.snails[i]; if (s !== this.snail) this.claim(s); if (!s) return; const a = h.S.s[i];
    if (RK[a[9]] && s.role !== RK[a[9]]) { G.setRole(s, RK[a[9]]); this.on.seat(s); }
    if (!(a[7] & 4)) return; // Computer steuert noch
    if (a[12] !== this.warpW) { const jump = this.warpW >= 0; this.warpW = a[12]; s.w = a[12]; this.mine = []; this.sq = a[13]; this.seg = { d: 0, c: 0, cut: 0 }; const p = this.point(a); s.face = p.face; s.p = p.p; s.h = p.h; if (jump) this.stats.warp++; }
    s.track = (d, c) => { const g = this.seg; g.d += d; g.c += c; if (s.cutting) g.cut = 1; if (!s.skip) g.paint = 1; if (g.d >= STEP) this.mark(s); };
    const pend = this.mine.filter(m => m.sq > a[13]); const ackd = this.mine.filter(m => m.sq <= a[13]).pop(); if (ackd) this.rtt = (this.rtt || 60) * 0.9 + (this.now() - ackd.at) * 0.1; s.ack = a[13];
    s.tank = Math.max(0, Math.min(s.cap, a[6] / 10 - pend.reduce((x, m) => x + m.c, 0) - this.seg.c)); s.port = a[8]; s.gull = !!(a[7] & 256); s.distress = !!(a[7] & 2); s.giving = a[7] >> 4 & 3; s.lk = !!(a[7] & 64); this.pend = pend.length;
  }
  mark(s) { const [u, v] = this.game.W.uv(s.face, s.p), g = this.seg; this.mine.push({ sq: ++this.sq, f: s.face, u: Math.round(u * 1000), v: Math.round(v * 1000), fl: (s.thick ? 1 : 0) | (g.cut ? 2 : 0) | (g.paint ? 0 : 4), c: g.c, at: this.now() }); this.seg = { d: 0, c: 0, cut: 0 }; }
  point(a) { const G = this.game, f = num(a[0], 0, G.W.nF - 1, 0) | 0, T = root.Sim.TANG[G.W.dir[f]], x = root.Sim.DIRS[T[0]], y = root.Sim.DIRS[T[2]]; return { face: f, p: [0, 1, 2].map(i => G.W.c[f * 3 + i] + x[i] * a[1] / 500 + y[i] * a[2] / 500), h: [a[3] / 50, a[4] / 50, a[5] / 50] }; }
  apply(h) { // ein Paket wird sichtbar
    const G = this.game, S0 = h.S; if (S0.p !== G.pi && PHASES[S0.p]) { G.pi = S0.p; G.warned = false; G.dur = S0.u; G.left = S0.l; if (G.phase.kind === 'rain') G.startRain(G.phase); }
    G.dur = S0.u; G.lightOk = !!S0.L; G.stats.coop = S0.x; G.stats.rescue = S0.y; G.stats.washed = S0.z; for (let t = 0; t < NT; t++) G.score[t] = +S0.c[t] || 0;
    S0.a.forEach((a, i) => { const g = G.W.goals[i]; if (!g) return; if (g.type === 'bomb' && Number.isInteger(a[NT + 2]) && a[NT + 2] < G.W.nF && (a[NT + 2] < 0 || G.W.dir[a[NT + 2]] === 2)) G.setBomb(g, a[NT + 2]); for (let t = 0; t < NT; t++) g.amt[t] = a[t] / 10; g.owner = a[NT]; g.done = !!a[NT + 1]; });
    if (h.d) { readTiles(G, h.d, (f, c) => applyTile(G, f, c));
      const me = this.snail, a = me && S0.s[G.snails.indexOf(me)]; if (me && a && a[14] === this.id && a[12] === this.warpW) for (const m of this.mine) if (m.sq > a[13]) this.stamp(me, m); }
    const my = this.snail && S0.s[G.snails.indexOf(this.snail)]; if (my && my[14] === this.id) this.mine = this.mine.filter(m => m.sq > my[13]);
    for (const e of h.E) { if (e[0] <= this.lastE) continue; this.lastE = e[0]; const [, , type, a, b, c, d, x, y, z] = e, sn = i => G.snails[i];
      if (type === 'score' && G.score[a] !== undefined) G.emit('score', { team: a, v: +b || 0, why: String(c), at: d ? { x: d[0], y: d[1], z: d[2] } : null }); if (type === 'done' && G.W.goals[a]) G.emit('done', { g: G.W.goals[a] });
      if ((type === 'phase' || type === 'soon') && PHASES[a]) G.emit(type, { phase: PHASES[a] }); if (type === 'result') G.emit('result', { ok: !!a, text: String(b) }); if ((type === 'distress' || type === 'ported' || type === 'swept') && sn(a)) G.emit(type, { s: sn(a) }); if (type === 'rescued' && sn(a) && sn(b)) G.emit(type, { s: sn(a), m: sn(b) });
      if (type === 'burst' && G.W.goals[a] && ALL.includes(b)) { const g = G.W.goals[a], bomb = g.type === 'bomb'; G.burst(bomb ? { ...g, x: num(x, 0, 99, 0), y: num(y, 0, 99, 0), z: num(z, 0, 99, 0) } : g, b, num(c, 0, 12, 3), num(d, 1, 3, 2), bomb); } }
    S0.s.forEach((a, i) => { const s = G.snails[i]; if (!s) return; s.peer = typeof a[14] === 'string' ? a[14] : ''; s.w = a[12]; s.mode = MODES[a[10]] || 'idle'; s.mate = G.snails[a[11]] || null; if (s === this.snail) return; if (RK[a[9]] && s.role !== RK[a[9]]) { G.setRole(s, RK[a[9]]); this.on.seat(s); }
      s.ack = a[13]; s.human = !!(a[7] & 4); s.tank = a[6] / 10; s.distress = !!(a[7] & 2); s.thick = !!(a[7] & 8); s.giving = a[7] >> 4 & 3; s.lk = !!(a[7] & 64); s.slow = a[7] & 128 ? 0.2 : 0; s.port = a[8]; s.gull = !!(a[7] & 256); s.moving = !!(a[7] & 1); });
    if (S0.o && !G.over) { G.total = S0.T || G.count.map(Math.round); G.over = true; }
  }
  stamp(s, m) { const G = this.game, p = this.point([m.f, m.u / 2, m.v / 2, 0, 0, 0]); G.brush({ team: s.team, role: s.role, face: p.face, p: p.p, tank: 1e6, cutting: !!(m.fl & 2), thick: !!(m.fl & 1), skip: !!(m.fl & 4) }); }
  play(dt) { // Bildzeitpunkt nachführen, zwischen zwei Paketen überblenden, eigene Schnecke direkt bewegen
    const G = this.game, B = this.buf, me = this.snail; if (!B.length || this.off === null) return;
    const want = this.now() / 1000 - this.off - (0.075 + this.jit), last = B[B.length - 1].t; if (this.rt === null) this.rt = Math.min(want, last); else { this.rt += dt * (1 + Math.max(-0.15, Math.min(0.15, (want - this.rt - dt) * 2))); if (want - this.rt > 1) this.rt = want; } this.rt = Math.min(this.rt, last);
    while (B.length > 1 && B[1].t <= this.rt) { this.done1(B[0]); B.shift(); } if (B[0].t <= this.rt || B.length === 1) this.done1(B[0]);
    const a = B[0], b = B[1] || a, k = b.t > a.t ? Math.max(0, Math.min(1, (this.rt - a.t) / (b.t - a.t))) : 0; G.t = this.rt; G.left = b.S.p === a.S.p ? a.S.l + (b.S.l - a.S.l) * k : a.S.l;
    G.snails.forEach((s, i) => { if (s === me && this.warpW >= 0) return; const A = a.S.s[i], Z = b.S.s[i]; if (!A || !Z) return; const p = this.point(A), q = this.point(Z), jump = Math.hypot(p.p[0] - q.p[0], p.p[1] - q.p[1], p.p[2] - q.p[2]) > 2, n = k < 0.5 || jump ? p : q; s.face = n.face; s.p = jump ? n.p : p.p.map((v, j) => v + (q.p[j] - v) * k); const h = p.h.map((v, j) => v + (q.h[j] - v) * k); s.h = Math.hypot(...h) > 0.1 ? h : q.h; });
    if (G.over) return;
    if (G.phase.kind === 'rain') G.rain(); G.tide();
    if (me && me.human && this.warpW >= 0) {
      me.slow = Math.max(0, me.slow - dt); me.blocked = Math.max(0, me.blocked - dt); me.moving = false; if (this.mine.length > 100) me.wish = null; // Verbindung hängt: nicht zu weit vorauslaufen
      if (me.gull) me.wish = null; if (me.wish && me.port > 0) me.port = 0; const was = me.full; G.crawl(me, dt); if (!me.moving && this.seg.d > 0.02) this.mark(me);
      me.full = G.W.base[me.face] === me.team && me.tank >= me.cap - 0.1; if (me.full && was === false) G.emit('full', { s: me });
    }
    G.connT -= dt; if (G.connT <= 0) { G.connT = 0.4; const lk = G.snails.map(s => s.lk); G.connect(); G.snails.forEach((s, i) => { if (s !== me) s.lk = lk[i]; }); }
    G.animate(dt);
  }
  done1(h) { if (h.used) return; h.used = true; try { this.apply(h); } catch (e) { if (!this.warned) { this.warned = true; console.warn('Paket verworfen', e); } } }
  watchHost() { // Leitung weg? Dann übernimmt der Nächste in der Reihe
    if (this.game.over || !this.visible) return; const now = this.now(), P = this.link.peers(), h = P.get(this.hostId), pk = this.pk; if (!pk || this.gotK < 0) return;
    if (pk.y === this.id) return this.take();
    const gone = !h, wait = gone ? 0.3 : LOST; const c = [this.id]; for (const [id, p] of P) if (id !== this.hostId && p.data && p.data.v && p.data.j === this.g && now - p.at < 1500) c.push(id); c.sort();
    if (now - this.lastPk > (wait + c.indexOf(this.id) * 1.2) * 1000) this.take();
  }
  take() { while (this.buf.length) this.done1(this.buf.shift()); this.lead(this.maxE + 1); this.hostId = null; }

  // ---------- je Bild ----------
  step(dt) { // liefert false, wenn gerade keine Partie läuft
    const G = this.game; this.moved = null;
    if (G) {
      this.receive(); if (this.moved) return true;
      if (this.role === 'host') { this.hear(); if (!G.over) { this.seats(); this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= 1 / 60 && !G.over) { this.acc -= 1 / 60; G.mark(); G.step(1 / 60); } this.collect(); } }
      else { this.play(dt); if (this.role === 'client') this.watchHost(); }
      this.names();
    }
    this.sendT -= dt; if (this.sendT <= 0) { this.sendT = G ? Math.max(this.sendT + SEND, 0) : 0.25; this.push(); } return !!G;
  }
  names() { const P = this.link.peers(); for (const s of this.game.snails) { const n = s.peer === this.id ? cleanName(this.me.name) : s.peer && P.get(s.peer) && P.get(s.peer).data ? cleanName(P.get(s.peer).data.n) : ''; const x = n || (s.peer ? 'Gast' : s.bot); if (s.name !== x) { s.name = x; this.on.seat(s, true); } } }
  help() { const s = this.snail; if (!s) return; if (this.role === 'host') this.game.callHelp(s); else if (!s.distress) this.act[0]++; }
  port() { const s = this.snail; if (!s) return; if (this.role === 'host') { if (s.gull) return; if (s.port > 0) s.port = 0; else this.game.startPort(s); } else this.act[1]++; }
  push(force) {
    const G = this.game, d = { n: cleanName(this.me.name), w: [this.me.team, this.me.role], k: [this.me.map, this.mapN], v: this.visible ? 1 : 0, j: G ? this.g : 0 };
    if (G && this.role === 'host' && (this.visible || force)) d.h = this.packet(); else if (this.farewell) { if (this.now() < this.farewell.until) d.h = this.farewell.h; else this.farewell = null; }
    if (G && this.role === 'client') {
      const s = this.snail; if (s && this.warpW >= 0) { const P = this.mine.filter(m => m.sq > s.ack), p = []; for (const m of P.slice(0, 110)) p.push(m.f, m.u, m.v, m.fl); const last = P.length ? P[Math.min(P.length, 110) - 1].sq : this.sq; d.i = { w: this.warpW, n: last, p, h: s.h.map(v => Math.round(v * 100)), f: s.act ? 1 : 0, a: this.act }; } else d.i = { w: -1, a: this.act };
      if (this.miss.length) { d.m = this.miss.map(m => m[0]).slice(0, 40); this.miss.forEach(m => m[1]--); this.miss = this.miss.filter(m => m[1] > 0); } const fw = G.film && this.want.size < 6 && G.film.want(); if (fw) d.f = fw; if (this.want.size) d.q = [...this.want.keys()].slice(0, 60);
    }
    this.stats.tx++; this.link.set(d);
  }
  synced() { return this.role === 'host' || (!!this.snail && this.warpW >= 0 && this.want.size < 25 && this.now() - this.t0 > 700); }
}
const solo = () => ({ id: 'ich', peers: () => new Map(), set() {} });
root.Net = { Match, packTiles, readTiles, applyTile, hashBlock, cleanName, cleanRules, solo };
if (typeof module !== 'undefined' && module.exports) module.exports = root.Net;
})(typeof globalThis !== 'undefined' ? globalThis : this);
