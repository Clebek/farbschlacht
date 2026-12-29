// Farbschlacht: Hauptkampagne „Die versiegte Quelle“. Regeln ohne Grafik, baut auf den Kletterleveln aus kampagne.js auf.
// Die Level stehen in quelle-level.js. Maße und Richtungen wie in kampagne.js, zusätzlich:
//   goals   reach: Ankommen genügt. dry: versiegter Brunnen, nur Zierde. body: steht auf diesem Bauteil
//   pots, pearls, paint: eine Zahl als letzter Eintrag nach den üblichen nennt das Bauteil, auf dem sie sitzen
//   drops   Tropfen: Erst wenn alle eingesammelt sind, lässt sich das Ziel öffnen. ink: Farbe am Start (statt tank), regrow: Sekunden, bis Farbtöpfe nachwachsen
//   bodies  bewegliche Bauteile: blocks an ihrem Platz in Lage 0, stops [x, y, z, Vierteldrehungen, Halt, Fahrt], axis und pivot zum Drehen, spin: 1 oder -1, nach dem letzten Halt in dieser Richtung weiter herum,
//           when: Schalter, von denen einer es öffnet (Lage 1), latch: bleibt danach offen
//   guards  Wächterinnen: team (1-3), role, cap (Speicher), speed, loop (Felder ihrer Runde), at (Anfang als Anteil). Am ersten Feld füllen sie nach
//   jets    Wasserstrahl: Kasten von/bis, Sekunden an, Sekunden aus, Versatz. plates: Schalter. mates: gefangene Schnecken { role, at }
//   lock    'guards': Ziel öffnet, wenn alle Wächterinnen festsitzen. all: alle Schnecken müssen ankommen. grey: Bauteil, das der Graue ist
(function (root) {
'use strict';
const Sim = root.Sim || require('./sim.js'), Kampagne = root.Kampagne || require('./kampagne.js'), { SS, N, H, MID, NT, DIRS, TANG, ROLES, rng } = Sim, { Solo, DN } = Kampagne;
const LEVELS = root.QuelleLevel || require('./quelle-level.js');
const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1], smooth = x => x * x * (3 - 2 * x), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const spin = (ax, c, s, v) => { const i = (ax + 1) % 3, j = (ax + 2) % 3, o = [0, 0, 0]; o[ax] = v[ax]; o[i] = c * v[i] - s * v[j]; o[j] = s * v[i] + c * v[j]; return o; };
const dirOf = v => DIRS.findIndex(d => d.every((x, i) => Math.abs(x - v[i]) < 0.01)), WARN = 0.8;

// Bewegliche Bauteile sind eigene kleine Welten am Rand des Gitters. Gemalt und gekrochen wird dort wie überall, nur das Bild und die Übergänge rechnen ihre Lage ein
function park(L) {
  if (!L.bodies) return L; const out = { ...L, blocks: L.blocks.slice() }, move = []; let x = 1, z = 57, deep = 0;
  for (const B of L.bodies) {
    const lo = [99, 99, 99], hi = [-99, -99, -99]; for (const [k, a, b, c, w, h, d] of B.blocks) if (k !== '-') [[a, w], [b, h], [c, d]].forEach(([p, q], i) => { lo[i] = Math.min(lo[i], p); hi[i] = Math.max(hi[i], p + q); });
    if (x + hi[0] - lo[0] > N - 1) { x = 1; z += deep + 2; deep = 0; } if (z >= 57 && z + hi[2] - lo[2] > N - 1) { z = 1; x = 1; deep = 0; } deep = Math.max(deep, hi[2] - lo[2]);
    const o = [x - MID - lo[0], 8 - lo[1], z - MID - lo[2]]; x += hi[0] - lo[0] + 2; if (hi[1] - lo[1] > H - 9) throw new Error(L.id + ': Bauteil zu hoch'); move.push(o); out.blocks.push(...B.blocks.map(([k, a, b, c, ...r]) => [k, a + o[0], b + o[1], c + o[2], ...r]));
  }
  const at = (p, b) => b === undefined ? p : [p[0] + move[b][0], p[1] + move[b][1], p[2] + move[b][2], ...p.slice(3)];
  out.goals = L.goals.map(g => ({ ...g, at: at(g.at, g.body) })); out.pots = (L.pots || []).map(p => at(p, p[5])); out.pearls = (L.pearls || []).map(p => at(p, p[4])); out.drops = (L.drops || []).map(p => at(p, p[4]));
  out.paint = (L.paint || []).map(p => { if (p[0] !== 'b' || p[10] === undefined) return p; const m = move[p[10]]; return ['b', p[1] + m[0], p[2] + m[1], p[3] + m[2], p[4] + m[0], p[5] + m[1], p[6] + m[2], ...p.slice(7, 10)]; });
  out.guards = (L.guards || []).map(g => ({ ...g, loop: g.loop.map(p => at(p, p[4])) })); out.move = move; return out;
}

class Quelle extends Solo {
  constructor(L0, team, role) {
    const L = park({ pots: [], pearls: [], tips: [], paint: [], ...L0 }); super(L, team, role);
    const W = this.W, me = this.human; this.saga = true; this.L = L0; this.clock = 0; this.party = [];
    if (L.ink) me.tank = L.ink;
    // Hier stehen Inseln frei im Meer: begehbar ist alles außer der Kaimauer und den Sockeln
    for (let f = 0; f < W.nF; f++) if (!W.walk[f] && !(W.F[f][1] === 0 && W.dir[f] !== 2) && W.base[f] < 0 && !W.goals.some(g => this.foot(g, f))) W.walk[f] = 1;
    this.free = W.walk.slice(); W.goals.forEach((g, i) => { const o = L.goals[i]; if (!o) return; g.reach = !!o.reach; g.dry = !!o.dry; g.body = o.body; if (g.dry) { g.done = true; for (const f of g.pad) W.padOf[f] = -1; } });
    this.makeBodies(L); this.drops = (L.drops || []).map(p => ({ face: this.spot(p), used: false })); this.plates = (L.plates || []).map(p => ({ face: this.spot(p), on: false }));
    this.jets = (L.jets || []).map(([x0, y0, z0, x1, y1, z1, on, off, k]) => { const lo = [x0 + MID, y0, z0 + MID], hi = [x1 + MID, y1, z1 + MID], F = []; for (let f = 0; f < W.nF; f++) if (W.bodyOf[f] < 0 && [0, 1, 2].every(i => W.c[f * 3 + i] > lo[i] - 0.1 && W.c[f * 3 + i] < hi[i] + 0.1)) F.push(f); return { lo, hi, on, off, k: k || 0, F, wet: false, soon: 0 }; });
    this.guards = (L.guards || []).map((g, i) => this.makeGuard(g, i)); this.crew = [me]; me.free = true;
    for (const m of L.mates || []) { const s = this.makeSnail(team, m.role, this.crew.length, true); s.free = false; s.tank = Math.round(s.cap * (m.tank ?? 1)); this.place(s, this.spot(m.at), null); this.crew.push(s); this.snails.push(s); }
    this.relink(); this.bodyStep(0); this.connect(); this.stop = this.snapshot(); this.events = [];
  }
  spot([x, y, z, d]) { const f = this.W.at(x + MID, y, z + MID, DN.indexOf(d)); if (f < 0) throw new Error(`${this.L.id}: Feld ${[x, y, z, d]} liegt nicht frei`); return f; }
  foot(g, f) { const c = this.W.c; return g.type !== 'bomb' ? this.W.dir[f] === 2 && c[f * 3 + 1] === g.y && Math.max(Math.abs(c[f * 3] - g.x), Math.abs(c[f * 3 + 2] - g.z)) <= (g.r || 1) : g.face === f; }

  // ---------- Bewegliche Bauteile ----------
  makeBodies(L) {
    const W = this.W; W.bodyOf = new Int8Array(W.nF).fill(-1); W.bodies = []; W.shape = W.kind; W.kind = W.kind.slice(); if (!L.bodies) return;
    const own = new Int8Array(N * N * H).fill(-1); // Würfel je Bauteil, vom Anfang aus über Nachbarn gesucht
    L.bodies.forEach((B, b) => { const m = L.move[b]; for (const [k, x, y, z, w, h, d] of B.blocks) if (k !== '-') for (let j = y; j < y + h; j++) for (let i = z; i < z + d; i++) for (let q = x; q < x + w; q++) own[W.id(q + MID + m[0], j + m[1], i + MID + m[2])] = b; });
    for (let f = 0; f < W.nF; f++) { const [x, y, z] = W.F[f]; W.bodyOf[f] = own[W.id(x, y, z)]; }
    const solid = W.solid, still = (x, y, z) => solid(x, y, z) && own[W.id(x, y, z)] < 0;
    L.bodies.forEach((B, id) => {
      const ax = 'xyz'.indexOf(B.axis || 'y'), p = B.pivot || [0, 0, 0], b = { id, B, ax, park: L.move[id], piv: [p[0] + MID, p[1] + 0.5, p[2] + MID], stops: B.stops.map(([x, y, z, a, hold, go]) => ({ d: [x, y, z], a: a || 0, hold: hold || 0, go: go || 1 })), u: 0, dock: -1, saved: [], open: false, off: B.phase || 0, faces: [] };
      for (let f = 0; f < W.nF; f++) if (W.bodyOf[f] === id) b.faces.push(f); b.sum = b.stops.reduce((a, s) => a + s.hold + s.go, 0); b.pose = this.poseAt(b, -1); W.bodies.push(b);
      // Übergänge je Halt vorab bestimmen: Wo liegt eine Kante des Bauteils an festem Stein?
      b.stops.forEach((s, i) => { s.edits = []; s.shut = []; const P = this.poseAt(b, i), cell = f => { const c = W.F[f], q = this.out(b, [c[0], c[1] + 0.5, c[2]], P); return [Math.round(q[0]), Math.round(q[1] - 0.5), Math.round(q[2])]; };
        for (const f of b.faces) {
          const n = this.turnV(b, DIRS[W.dir[f]], P).map(Math.round), c = cell(f), e = [c[0] + n[0], c[1] + n[1], c[2] + n[2]]; if (still(...e)) { s.shut.push(f, W.at(...e, dirOf(n) ^ 1)); continue; }
          for (let k = 0; k < 4; k++) {
            const old = W.shape[f * 4 + k]; if (old === 1) continue; const t = this.turnV(b, DIRS[TANG[W.dir[f]][k]], P).map(Math.round), A = e.map((v, j) => v + t[j]), Q = c.map((v, j) => v + t[j]); let g = -1, kind = 0, back = null;
            if (still(...A)) { g = W.at(...A, dirOf(t) ^ 1); kind = 1; back = n.map(v => -v); } else if (old === 2 && still(...Q)) { g = W.at(...Q, dirOf(n)); back = t.map(v => -v); }
            if (g < 0) continue; const m = TANG[W.dir[g]].indexOf(dirOf(back)); s.edits.push([f * 4 + k, g, kind, m], [g * 4 + m, f, kind, k]);
          }
        }
      });
    });
    W.hop = (o, f, g) => { const a = W.bodyOf[f], b = W.bodyOf[g]; if (a === b) return; let p = o.p, h = o.h; if (a >= 0) { p = this.out(W.bodies[a], p); h = this.turnV(W.bodies[a], h); } if (b >= 0) { p = this.into(W.bodies[b], p); h = this.unturn(W.bodies[b], h); } for (let i = 0; i < 3; i++) { o.p[i] = p[i]; o.h[i] = h[i]; } };
    W.wall = (x, y, z) => still(x, y, z) || W.bodies.some(b => { const q = this.into(b, [x, y + 0.5, z]); return W.solid(Math.round(q[0]), Math.round(q[1] - 0.5), Math.round(q[2])) && own[W.id(Math.round(q[0]), Math.round(q[1] - 0.5), Math.round(q[2]))] === b.id; });
  }
  poseAt(b, i) { const s = b.stops[Math.max(0, i)]; return { d: s.d.slice(), a: s.a, c: COS[s.a & 3], s: SIN[s.a & 3], stop: Math.max(0, i) }; }
  between(b, i, k) { const S = b.stops, p = S[i], j = (i + 1) % S.length, q = S[j], e = smooth(k), a = p.a + ((b.B.spin && j === 0 ? q.a + 4 * b.B.spin : q.a) - p.a) * e, w = a * Math.PI / 2; return { d: p.d.map((v, n) => v + (q.d[n] - v) * e), a, c: Math.cos(w), s: Math.sin(w), stop: -1 }; }
  turnV(b, v, P = b.pose) { return spin(b.ax, P.c, P.s, v); }
  unturn(b, v, P = b.pose) { return spin(b.ax, P.c, -P.s, v); }
  out(b, p, P = b.pose) { const q = spin(b.ax, P.c, P.s, [0, 1, 2].map(i => p[i] - b.park[i] - b.piv[i])); return q.map((v, i) => v + b.piv[i] + P.d[i]); }
  into(b, p, P = b.pose) { const q = spin(b.ax, P.c, -P.s, [0, 1, 2].map(i => p[i] - b.piv[i] - P.d[i])); return q.map((v, i) => v + b.piv[i] + b.park[i]); }
  where(f, p) { const b = this.W.bodyOf[f]; return b < 0 ? p : this.out(this.W.bodies[b], p); } // Ort in der sichtbaren Welt
  pos(s) { return this.where(s.face, s.p); }
  spotAt(f) { return this.where(f, this.W.c.subarray(f * 3, f * 3 + 3)); }
  normal(f) { const b = this.W.bodyOf[f], n = DIRS[this.W.dir[f]]; return b < 0 ? n : this.turnV(this.W.bodies[b], n); }
  timed(b) { // Lage nach der Uhr oder nach dem Schalter
    const S = b.stops; if (b.B.when) { b.u = Math.max(0, Math.min(1, b.u + (b.open ? 1 : -1) * this.dt / S[0].go)); return b.u === 0 ? this.poseAt(b, 0) : b.u === 1 ? this.poseAt(b, 1) : this.between(b, 0, b.u); }
    let t = (this.clock + b.off) % b.sum; for (let i = 0; i < S.length; i++) { if (t < S[i].hold) return this.poseAt(b, i); t -= S[i].hold; if (t < S[i].go) return this.between(b, i, t / S[i].go); t -= S[i].go; } return this.poseAt(b, 0);
  }
  bodyStep(dt) {
    const W = this.W; this.dt = dt; for (const b of W.bodies) {
      if (b.B.when) { const on = b.B.when.some(i => this.plates[i].on); if (on && !b.open) this.emit('gear', { b, open: true }); b.open = on || (b.open && !!b.B.latch); }
      b.last = b.pose; const P = b.pose = this.timed(b); if (P.stop !== b.dock) { this.undock(b); if (P.stop >= 0) this.dock(b, P.stop); }
    }
  }
  undock(b) { const W = this.W; for (const [e, n, k, r] of b.saved.reverse()) { W.nb[e] = n; W.kind[e] = k; W.rev[e] = r; } b.saved = []; if (b.dock >= 0) for (const f of b.stops[b.dock].shut) W.walk[f] = this.free[f]; b.dock = -1; }
  dock(b, i) {
    const W = this.W, S = b.stops[i]; b.dock = i; for (const [e, n, k, r] of S.edits) { b.saved.push([e, W.nb[e], W.kind[e], W.rev[e]]); W.nb[e] = n; W.kind[e] = k; W.rev[e] = r; }
    for (const f of S.shut) W.walk[f] = 0; const shut = new Set(S.shut); for (const s of this.snails) if (shut.has(s.face)) this.slip(s);
  }
  slip(s) { // Fläche wird verdeckt: zum nächsten freien Feld ausweichen
    const W = this.W, seen = new Set([s.face]), q = [s.face]; for (let i = 0; i < q.length; i++) { if (W.walk[q[i]]) { this.place(s, q[i], null); s.last = null; return; } for (let k = 0; k < 4; k++) { const g = W.nb[q[i] * 4 + k]; if (g >= 0 && !seen.has(g)) { seen.add(g); q.push(g); } } }
  }
  plan(s, target, lam) { return super.plan(s, this.W.bodies.length && typeof target === 'number' ? f => f === target : target, lam); }
  near(a, b, r) { return dist(this.pos(a), this.pos(b)) < r; }
  touch(s, f, r) { return dist(this.spotAt(f), this.pos(s)) < r; }

  // ---------- Wächterinnen ----------
  route(a, b) { // kürzester Weg über die Flächen, möglichst ohne Knicke
    const W = this.W, best = new Map([[a * 5 + 4, 0]]), prev = new Map(), open = [[0, a * 5 + 4]]; let end = -1;
    while (open.length) { let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const [c, e] = open.splice(m, 1)[0]; if (c > best.get(e)) continue; const f = e / 5 | 0, from = e % 5; if (f === b) { end = e; break; }
      for (let k = 0; k < 4; k++) { const g = W.nb[f * 4 + k]; if (g < 0 || !W.walk[g] || W.bodyOf[g] !== W.bodyOf[f] || k === from) continue; const n = g * 5 + W.rev[f * 4 + k], d = c + (from < 4 && k !== (from ^ 1) ? 1.4 : 1); if (!(best.get(n) <= d)) { best.set(n, d); prev.set(n, e); open.push([d, n]); } } }
    if (end < 0) throw new Error(`${this.L.id}: Runde einer Wächterin ist unterbrochen`); const P = []; for (let e = end; e !== undefined; e = prev.get(e)) P.push(e / 5 | 0); return P.reverse();
  }
  makeGuard(o, i) {
    const team = (this.human.team + (o.team || 1)) % NT, s = this.makeSnail(team, o.role || 'all', i, false), loop = []; o.loop.forEach((p, j) => { const P = this.route(this.spot(p), this.spot(o.loop[(j + 1) % o.loop.length])); loop.push(...P.slice(0, -1)); });
    Object.assign(s, { guard: true, loop, li: Math.floor((o.at || 0) * loop.length), cap: o.cap || 6, tank: o.cap || 6, spd: ROLES[s.role].speed * (o.speed || 0.7), home: loop[0], stuck: false, held: 0 });
    const n = loop.length; for (let j = 0; j < n; j++) { const f = loop[j], e = [0, 1, 2, 3].find(k => this.W.nb[f * 4 + k] === loop[(j + 1) % n]), b = [0, 1, 2, 3].find(k => this.W.nb[f * 4 + k] === loop[(j + n - 1) % n]); this.half(f, e, team, o.lev || 1, ROLES[s.role].wid); this.half(f, b, team, o.lev || 1, ROLES[s.role].wid); }
    this.place(s, loop[s.li], null); const t = this.W.c.subarray(loop[(s.li + 1) % n] * 3), c = this.W.c.subarray(s.face * 3); s.h = [t[0] - c[0], t[1] - c[1], t[2] - c[2]]; this.snails.push(s); return s;
  }
  half(f, e, t, l, wid = 1) { const S = Sim.S; for (let i = 0; i <= 4; i++) for (let j = -4; j <= 4; j++) { const u = e < 2 ? 4 + (e ? -i : i) : 4 + j, v = e < 2 ? 4 + j : 4 + (e === 3 ? -i : i), a = Math.abs(j) / wid; this.dab(f * SS + v * S + u, f, t, l, a < 2.6 ? 255 : a < 3.4 ? 205 : a < 4.2 ? 60 : 0); } }
  patrol(s, dt) {
    const W = this.W, n = s.loop.length; s.slow = Math.max(0, s.slow - dt); s.blocked = Math.max(0, s.blocked - dt); s.moving = false; if (s.stuck) return;
    if (this.touch(s, s.home, 1.6)) s.tank = Math.min(s.cap, s.tank + 20 * dt);
    for (let j = 0; j < 4; j++) if (s.loop[(s.li + j) % n] === s.face) { s.li = (s.li + j) % n; break; }
    const f = s.loop[s.li], g = s.loop[(s.li + 1) % n]; let w;
    if (s.face !== f) w = [0, 1, 2].map(a => W.c[f * 3 + a] - s.p[a]); else { const k = [0, 1, 2, 3].find(k => W.nb[f * 4 + k] === g), t = DIRS[TANG[W.dir[f]][k]], e = [0, 1, 2].map(a => W.c[f * 3 + a] + t[a] * 0.56 - s.p[a]); w = Math.hypot(...e) < 0.06 ? t.slice() : e; }
    const o = s.p.slice(), was = s.face; s.wish = w; this.crawl(s, dt); s.held = s.face === was && dist(o, s.p) < 0.2 * dt ? s.held + dt : 0;
    if (s.held > 1.6 && s.tank < 0.6) { s.stuck = true; s.distress = true; this.emit('trapped', { s }); if (this.L.lock === 'guards' && this.guards.every(g => g.stuck)) this.emit('unlock', {}); }
    else if (s.held > 5) { s.held = 0; s.li = (s.li + 1) % n; this.place(s, s.loop[s.li], s.h); }
  }

  // ---------- Rückkehr zum letzten Farbtopf: Alles steht wieder wie in jenem Moment ----------
  snapshot() {
    const s = this.human; return { face: s.face, tank: s.tank, h: s.h.slice(), who: this.crew.indexOf(s), ink: this.ink, own: this.own.slice(), amt: this.amt.slice(), lev: this.lev.slice(), goals: this.W.goals.map(g => [g.amt.slice(), g.face, g.done, g.owner]), pots: this.pots.map(p => p.used), drops: this.drops.map(p => p.used),
      snails: this.snails.map(s => ({ face: s.face, p: s.p.slice(), h: s.h.slice(), tank: s.tank, free: s.free, stuck: s.stuck, li: s.li })) };
  }
  save(s) { if (this.saga) this.stop = this.snapshot(); else super.save(s); }
  back(why) {
    if (this.over || this.won) return; const s = this.human, C = this.stop, F = this.W.level.flood, W = this.W; this.falls++; this.emit(why === 'port' ? 'port' : 'caught', { s, why });
    if (W.level.base) { s.tank = 0; const f = W.bases[s.team].spawn[2]; this.place(s, f, null); s.port = 0; s.wish = null; this.emit('ported', { s }); return; } // mit eigenem Brunnen: Farbe weg, Wege bleiben
    if (F) { const y = W.c[C.face * 3 + 1] - 3.5 - Sim.EBB; this.wave = Math.min(this.wave, y > 0 ? y / F[1] : -F[0]); this.level = this.sea; }
    this.bursts = []; for (let q = 0; q < this.own.length; q++) if (this.own[q] !== C.own[q] || this.amt[q] !== C.amt[q] || this.lev[q] !== C.lev[q]) this.put(q, q / SS | 0, C.own[q], C.amt[q], C.lev[q]); this.relink(); this.ink = C.ink;
    W.goals.forEach((g, i) => { const [a, f, d, o] = C.goals[i]; if (g.type === 'bomb') this.setBomb(g, f); g.amt = a.slice(); g.done = d; g.owner = o; }); this.pots.forEach((p, i) => { p.used = C.pots[i]; }); this.drops.forEach((p, i) => { p.used = C.drops[i]; });
    this.snails.forEach((s, i) => { const o = C.snails[i]; Object.assign(s, { face: o.face, p: o.p.slice(), h: o.h.slice(), tank: o.tank, free: o.free, stuck: o.stuck, li: o.li, distress: !!o.stuck, held: 0, wish: null, act: false, slow: 0, blocked: 0, port: 0, last: null }); if (!W.walk[s.face]) this.slip(s); });
    this.human = this.crew[C.who]; this.connT = 0; this.emit('ported', { s: this.human });
  }

  // ---------- Schnecken wechseln ----------
  swap(i) {
    const n = this.crew.length, now = this.crew.indexOf(this.human); if (i === undefined) { i = now; do i = (i + 1) % n; while (!this.crew[i].free); } const s = this.crew[i]; if (!s || !s.free || s === this.human) return false;
    this.human.wish = null; this.human.act = this.human.thick = false; this.human = s; this.emit('swap', { s }); return true;
  }

  // ---------- Ablauf ----------
  get ready() { const L = this.L; return this.drops.every(d => d.used) && (L.lock !== 'guards' || this.guards.every(g => g.stuck)); }
  accepts(g, t) { if (g.dry || g.done || !this.saga || (!this.ready && g.type !== 'bomb')) return 0; if (g.reach) return !this.over && !this.won && t === this.human.team ? g.need : 0; return super.accepts(g, t); }
  actOn(s, dt) {
    const g = this.W.goals[this.W.padOf[s.face]]; if (g && !g.reach && this.accepts(g, s.team) > 0) return super.actOn(s, dt); if (s.tank <= 0) return;
    const m = this.crew.filter(o => o !== s && o.free && o.tank < o.cap - 1 && this.near(s, o, 2.2)).sort((a, b) => a.tank / a.cap - b.tank / b.cap)[0]; if (!m) return; const v = Math.min(s.tank, 22 * dt, m.cap - m.tank); s.tank -= v; m.tank += v; s.giving = 2;
  }
  arrive() {
    if (!this.ready) return; for (const g of this.W.goals) { if (!g.reach || g.done) continue; const there = s => this.W.padOf[s.face] === g.id; if (!(this.L.all ? this.crew.every(s => s.free && there(s)) : this.crew.some(there))) continue;
      g.amt[this.human.team] = g.need; g.owner = this.human.team; g.done = true; this.emit('done', { g }); if (this.W.goals.every(o => o.type === 'bomb' || o.done)) { this.won = true; this.endT = 1.6; this.emit('won', {}); } }
  }
  celebrate() { // Der Ort wird bunt: der Reihe nach Kleckse in allen Farben, vom Ziel nach außen
    const g = this.W.goals.find(g => g.done && !g.dry), W = this.W, r = rng(5), c = [g.x, g.y, g.z], all = []; this.endT = 3.6; for (let i = 0; i < 400 && all.length < 16; i++) { const f = r() * W.nF | 0, p = Array.from(W.c.subarray(f * 3, f * 3 + 3)); if (W.bodyOf[f] >= 0 && W.bodyOf[f] !== g.body) continue; if (W.sky[f] && all.every(a => dist(a.p, p) > 6)) all.push({ p, k: 0 }); }
    all.sort((a, b) => dist(a.p, c) - dist(b.p, c)); this.party = [{ p: c, t: 0, team: this.human.team, r: 7 }, ...all.map((a, i) => ({ p: a.p, t: 0.25 + i * 0.16, team: i % NT, r: 4.5 + i % 3 }))];
  }
  jetStep(dt) {
    for (const j of this.jets) {
      const T = j.on + j.off, t = (this.clock + j.k) % T, wet = t < j.on; j.soon = wet ? 1 : Math.max(0, 1 - (T - t) / WARN); if (wet && !j.wet) this.emit('jet', { j }); j.wet = wet; if (!wet) continue;
      this.quiet = true; for (const f of j.F) for (let q = f * SS; q < f * SS + SS; q++) if (this.amt[q]) this.put(q, f, -1, 0, 0); this.quiet = false;
      for (const s of this.crew) if (s.free) { const p = this.pos(s); if (p.every((v, i) => v > j.lo[i] - 0.15 && v < j.hi[i] + 0.15)) { this.back('jet'); return; } }
    }
  }
  greyStep(dt) { // Der Graue saugt die Farbe auf, über die er kriecht
    const W = this.W, b = W.bodies[this.L.grey]; if ((this.slurp = (this.slurp || 0) - dt) > 0) return; this.slurp = 0.2; const c = b.piv.map((v, i) => v + b.pose.d[i]), R = this.L.reach || 8;
    for (let f = 0; f < W.nF; f++) if (W.bodyOf[f] < 0 && this.tot[f] > 0 && Math.hypot(W.c[f * 3] - c[0], W.c[f * 3 + 2] - c[2]) < R && W.c[f * 3 + 1] < (this.L.under || 7)) for (let q = f * SS; q < f * SS + SS; q++) if (this.amt[q]) this.put(q, f, -1, 0, 0);
  }
  step(dt) {
    if (this.over) return; this.t += dt; this.clock += dt; const s = this.human;
    if (this.won) { if (!this.party.length && !this.cheer) { this.cheer = true; this.bursts = []; this.celebrate(); } for (const p of this.party) if (p.t !== null && (p.t -= dt) <= 0) { p.t = null; this.burst({ x: p.p[0], y: p.p[1], z: p.p[2], type: 'cheer' }, p.team, p.r, 2, true); } if ((this.endT -= dt) <= 0) { this.over = true; this.total = this.count.map(Math.round); this.emit('over', {}); return; } for (const c of this.crew) { c.wish = null; c.act = false; } }
    else if (this.time > 0 || s.moving) { this.time += dt; if (this.L.flood) this.wave += dt; if (this.L.rain) this.left -= dt; }
    if (this.ph.kind === 'rain') this.rain(); this.tide(); if (this.left <= 0) this.nextPhase();
    for (const p of this.plates) { const on = this.crew.some(c => c.free && this.touch(c, p.face, 1.05)); if (on !== p.on) this.emit('plate', { p, on }); p.on = on; }
    this.bodyStep(dt); if (this.L.grey !== undefined && !this.won) this.greyStep(dt);
    this.connT -= dt; if (this.connT <= 0) { this.connT = 0.4; this.connect(); }
    if (!this.won && this.pos(this.human)[1] < 0.3) { this.back('sea'); return; }
    if (!this.won) { const f = this.falls; this.jetStep(dt); for (const g of this.guards) { this.patrol(g, dt); if (!g.stuck && this.falls === f) { const c = this.crew.find(c => c.free && dist(this.pos(c), this.pos(g)) < 0.8); if (c) this.back('guard'); } } if (this.falls !== f) return this.animate(dt); }
    for (const c of this.crew) if (c.free) { if (c !== this.human) { c.wish = null; c.act = c.thick = false; } this.stepSnail(c, dt); }
    const me = this.human; if (!this.won) {
      for (const c of this.crew) if (!c.free && this.crew.some(o => o.free && this.near(o, c, 1.5))) { c.free = true; this.emit('freed', { s: c }); }
      for (const p of this.pearls) if (!p.used && this.touch(me, p.face, 1.1)) { p.used = true; this.emit('pearl', { face: p.face }); }
      for (const p of this.drops) if (!p.used && this.touch(me, p.face, 1)) { p.used = true; this.emit('drop', { face: p.face, n: this.drops.filter(d => d.used).length }); if (this.ready) this.emit('unlock', {}); }
      for (const p of this.pots) { if (p.used && this.L.regrow && (p.t = (p.t ?? this.L.regrow) - dt) <= 0) { p.used = false; p.t = undefined; } if (!p.used && me.tank < me.cap - 0.5 && this.touch(me, p.face, 1.1)) { p.used = true; p.t = undefined; me.tank = Math.min(me.cap, me.tank + p.v); this.save(me); this.emit('pot', { face: p.face, v: p.v }); } }
      this.arrive();
    }
    this.animate(dt); this.tipT -= dt; const P = this.pos(me); this.L.tips.forEach(([x, y, z, r], i) => { if (i > this.tipAt && dist(P, [x + MID, y, z + MID]) < r) { this.tipAt = i; this.tipT = 14; } });
  }

  // ---------- Texte und Wegweiser ----------
  hint() {
    const h = this.human, g = this.W.goals[this.W.padOf[h.face]]; if (this.won) return '';
    if (g && !g.dry && !g.done && !this.ready) return this.drops.some(d => !d.used) ? 'Der Brunnen wartet noch auf Tropfen. Sammle erst alle ein.' : 'Der Brunnen wird bewacht. Setz zuerst alle Wächterinnen fest.';
    if (g && g.reach && this.L.all && this.ready) return 'Gleich geschafft! Alle Schnecken müssen zum Brunnen. [Wechseln] holt die nächste.';
    if (!(g && !g.reach && this.accepts(g, h.team) > 0) && this.crew.length > 1 && h.tank > 1 && this.crew.some(o => o !== h && o.free && o.tank < o.cap * 0.5 && this.near(o, h, 2.2)) && !(this.tipT > 0)) return '[Leertaste] halten: Farbe abgeben. [Wechseln] steuert die andere Schnecke.';
    return super.hint().replace('zum letzten Farbtopf', this.falls || this.pots.some(p => p.used) ? 'zum letzten Eimer' : 'zum Anfang').replaceAll('zur Basis', 'zum Brunnen');
  }
  labels() { // [Name, Ort, Text, Klasse, Farbe (Team oder Wert), auch außerhalb des Bilds zeigen]
    const o = [], h = this.human, P = this.pos(h), up = (f, k) => { const c = this.spotAt(f), n = this.normal(f); return [c[0] + n[0] * k, c[1] + (n[1] < -0.5 ? -k - 0.3 : n[1] * k), c[2] + n[2] * k]; }, n = this.drops.filter(d => !d.used).length;
    for (const g of this.W.goals) { if (g.dry || g.done || (g.type === 'bomb' && g.face < 0)) continue; const need = Math.ceil(g.need - g.amt[h.team]), b = this.W.bodies[g.body], c = b ? this.out(b, [g.x, g.y, g.z]) : [g.x, g.y, g.z]; o.push(['g' + g.id, [c[0], c[1] + (g.type === 'spring' ? 3.6 : g.type === 'bomb' ? 2.3 : 4), c[2]], g.type === 'bomb' ? `Farbbombe: noch ${need}` : !this.ready ? (n ? `${g.name}: erst ${n} Tropfen` : `${g.name}: bewacht`) : g.reach ? g.name : `${g.name}: noch ${need}`, '', this.ready ? '#0b78b8' : '#7a869f', g.type !== 'bomb']); }
    this.pots.forEach((p, i) => { if (!p.used && dist(this.spotAt(p.face), P) < 15) o.push(['t' + i, up(p.face, 1.3), `Eimer: ${p.v}`, 'pot', '#24304f']); }); this.drops.forEach((p, i) => { if (!p.used) o.push(['d' + i, up(p.face, 1.4), 'Tropfen', '', '#0b78b8', true]); });
    this.plates.forEach((p, i) => { if (!p.on && dist(this.spotAt(p.face), P) < 22) o.push(['p' + i, up(p.face, 0.9), 'Schalter', '', '#ffb800']); });
    this.crew.forEach((s, i) => { if (s !== h) { const c = this.pos(s); o.push(['c' + i, [c[0], c[1] + 1.5, c[2]], s.free ? s.name : `${s.name} ist gefangen`, s.free ? 'pl' : 'sos', s.team, true]); } }); this.guards.forEach((s, i) => { const c = this.pos(s); if (dist(c, P) < 24) o.push(['w' + i, [c[0], c[1] + 1.4, c[2]], s.stuck ? 'sitzt fest' : 'Wächterin', s.stuck ? 'sos' : 'pl', s.team]); });
    if (this.W.level.base && h.tank < h.cap * 0.4) { const b = this.W.bases[h.team]; o.push(['base', [b.x, b.y + 4, b.z], 'Dein Brunnen', 'base', h.team, true]); } return o;
  }
}
const api = { LEVELS, Quelle, park };
if (typeof module !== 'undefined' && module.exports) module.exports = api; root.Quelle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
