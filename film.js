// Farbschlacht: Zeitraffer. Jeder Browser zeichnet die Partie selbst auf; wer später kommt, bekommt den Anfang
// grob (ein Eintrag je Feld) in kleinen Häppchen von der Leitung nachgereicht. Ohne Grafik, in Node testbar.
(function (root) {
'use strict';
const { S, SS, ALL, NT } = root.Sim, SHOT = 1, PIECE = 1400, VOID = 32767; // SHOT: ein Bild je Sekunde Spielzeit
const enc = u => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }, dec = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const val = (g, q) => g.amt[q] >= 128 ? (g.own[q] + 1) << 2 | g.lev[q] : 0;
class List { // wachsende Zahlenliste
  constructor(T) { this.a = new T(4096); this.n = 0; }
  push(v) { if (this.n === this.a.length) { const b = new this.a.constructor(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
}
class Film {
  constructor(g, late) {
    this.g = g; g.film = this; this.late = !!late; this.t0 = null; this.next = 0; this.touch = new Set(); const n = g.W.nF;
    this.last = new Uint8Array(n * SS); this.q = new List(Uint32Array); this.v = new List(Uint8Array); this.shots = []; // Bilder: { t, a, b, pi, own, c }
    this.coarse = new Uint8Array(n); this.log = []; this.pre = null; this.get = late ? { id: 0, parts: [], n: 0 } : null; this.snap = null;
  }
  add(f) { this.touch.add(f); }
  tick(force) {
    const g = this.g; if (this.t0 === null) { this.t0 = g.t; this.next = g.t; for (let f = 0; f < g.W.nF; f++) this.touch.add(f); }
    if (g.t < this.next && !force) return; this.next = g.t + SHOT; const a = this.q.n, t = g.t;
    for (const f of this.touch) {
      for (let q = f * SS, e = q + SS; q < e; q++) { const v = val(g, q); if (v !== this.last[q]) { this.last[q] = v; this.q.push(q); this.v.push(v); } }
      let m = 0; for (const k of ALL) if (g.area[f * NT + k] > 0.3 && (!m || g.area[f * NT + k] > g.area[f * NT + m - 1])) m = k + 1; if (m !== this.coarse[f]) { this.coarse[f] = m; this.log.push([t, f, m]); }
    }
    this.touch.clear(); this.shots.push({ t, a, b: this.q.n, pi: g.over ? 99 : g.pi, own: g.W.goals.map(x => x.owner), c: g.count.map(Math.round) });
  }
  // ---------- Anfang nachreichen ----------
  pack() { // grobe Aufzeichnung als Text
    const L = this.pre ? this.pre.log.concat(this.log.filter(e => e[0] > this.t0 + 0.01)) : this.log, b = []; let s = 0;
    for (const [t, f, m] of L) { let d = Math.max(0, Math.round(t) - s); s += d; while (d > 63) { const x = VOID << 3 | 0; b.push(x >> 10, x >> 2 & 255, (x & 3) << 6 | 63); d -= 63; } const x = f << 3 | m; b.push(x >> 10, x >> 2 & 255, (x & 3) << 6 | d); }
    const marks = (this.pre ? this.pre.shots : []).concat(this.shots), M = []; let k = ''; for (const o of marks) { const y = o.pi + '|' + o.own.join(); if (y !== k) { k = y; M.push([Math.round(o.t), o.pi, o.own]); } }
    return JSON.stringify(M) + '#' + enc(Uint8Array.from(b));
  }
  serve(id, i, now) { // ein Häppchen für eine Anfrage
    if (!this.snap || (id !== this.snap.id && now - this.snap.at > 15000)) this.snap = { id: 1 + (Math.random() * 1e6 | 0), at: now, s: this.pack() };
    const p = this.snap, n = Math.ceil(p.s.length / PIECE), k = id === p.id && i >= 0 && i < n ? i | 0 : 0; return [p.id, k, n, p.s.slice(k * PIECE, (k + 1) * PIECE)];
  }
  want() { const w = this.get; if (!w) return null; let i = 0; while (w.parts[i] !== undefined) i++; return [w.id, i]; }
  receive(r) {
    const w = this.get; if (!w || !Array.isArray(r) || typeof r[3] !== 'string' || !(r[2] > 0 && r[2] < 1000) || !(r[1] >= 0 && r[1] < r[2])) return;
    if (r[0] !== w.id) { w.id = r[0]; w.parts = []; } w.parts[r[1]] = r[3]; let n = 0; for (let i = 0; i < r[2]; i++) if (w.parts[i] !== undefined) n++; if (n < r[2]) return;
    this.get = null; try { this.unpack(w.parts.join('')); } catch (e) { this.pre = null; }
  }
  unpack(s) {
    const k = s.indexOf('#'), M = JSON.parse(s.slice(0, k)), b = dec(s.slice(k + 1)), log = [], n = this.g.W.nF, G = this.g.W.goals.length; let t = 0;
    for (let i = 0; i + 2 < b.length; i += 3) { t += b[i + 2] & 63; const x = b[i] << 10 | b[i + 1] << 2 | b[i + 2] >> 6, f = x >> 3; if (f < n && (x & 7) <= NT) log.push([t, f, x & 7]); }
    const end = this.t0 === null ? Infinity : this.t0, shots = [], c = ALL.map(() => 0), cur = new Uint8Array(n); let i = 0, j = 0, mk = { pi: 0, own: new Array(G).fill(-1) }; const L = log.filter(e => e[0] < end);
    for (let u = 0; i < L.length && u < 7200; u++) { const a = i; for (; i < L.length && L[i][0] <= u; i++) { const [, f, m] = L[i]; if (cur[f]) c[cur[f] - 1]--; cur[f] = m; if (m) c[m - 1]++; } while (j < M.length && M[j][0] <= u) { const y = M[j++]; if (Array.isArray(y[2]) && y[2].length === G) mk = { pi: y[1] | 0, own: y[2] }; } shots.push({ t: u, a, b: i, pi: mk.pi, own: mk.own, c: c.slice() }); }
    this.pre = { log: L, shots };
  }
  // ---------- Abspielen ----------
  player() {
    const F = this, n = F.g.W.nF, P = { own: new Int8Array(n * SS).fill(-1), amt: new Uint8Array(n * SS), lev: new Uint8Array(n * SS), i: 0, all: (F.pre ? F.pre.shots.map(s => [s, true]) : []).concat(F.shots.map(s => [s, false])) };
    P.length = P.all.length; const set = (q, v) => { P.own[q] = v ? (v >> 2) - 1 : -1; P.amt[q] = v ? 255 : 0; P.lev[q] = v & 3; };
    P.seek = (to, dirty) => { // spielt bis Bild to vor und meldet geänderte Felder
      for (; P.i < Math.min(to, P.length); P.i++) {
        const [s, pre] = P.all[P.i]; if (!pre && P.i && P.all[P.i - 1][1]) { P.own.fill(-1); P.amt.fill(0); P.lev.fill(0); for (let f = 0; f < n; f++) dirty(f); }
        if (pre) for (let i = s.a; i < s.b; i++) { const [, f, m] = F.pre.log[i]; for (let q = f * SS; q < f * SS + SS; q++) set(q, m ? m << 2 | 2 : 0); dirty(f); }
        else for (let i = s.a; i < s.b; i++) { const q = F.q.a[i]; set(q, F.v.a[i]); dirty(q / SS | 0); }
      }
      return P.length ? P.all[Math.max(0, P.i - 1)][0] : null;
    };
    return P;
  }
}
root.Film = Film; if (typeof module !== 'undefined' && module.exports) module.exports = Film;
})(typeof globalThis !== 'undefined' ? globalThis : this);
