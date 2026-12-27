// Farbschlacht: Einführungskampagne. Kleine Kletterlevel für eine einzelne Schnecke, ohne Grafik.
// Die Level selbst stehen in level.js, godot/sim/Kampagne.cs liest dieselbe Datei. Regeln immer in beiden ändern.
//
// Maße zählen von der Mitte aus, y ab dem Meeresboden. Richtungen: e w = x, u d = y, s n = z.
//   blocks  b Mauerwerk, B Haus mit Fenstern, - wegnehmen: x, y, z, Breite, Höhe, Tiefe
//   paint   b Kasten: von, bis, Seiten, Farbe (0 eigene, 1-3 fremde), Stärke (0 wischt weg)
//           l Linie: Startfeld, Blickrichtung, Weg (F vor, L/R drehen, [ ] Abzweig), Farbe, Stärke
//   pots    Farbtopf: Feld, Menge. Füllt auf und ist Zwischenstopp. pearls: versteckte Perlen. bombs: Feld, Bedarf, Umkreis
//   flood   Wartezeit, Anstieg je Sekunde, höchster Stand. rain: Pause, Dauer. star: dritter Stern (ink Farbe, time Sekunden)
(function (root) {
'use strict';
const LEVELS = root.Levels || require('./level.js'), Sim = root.Sim || require('./sim.js'), { Game, S, SS, N, H, MID, NT, DIRS, TANG, EBB, noise3, finishWorld, rng } = Sim;
const DN = 'ewudsn', SOFT = [255, 255, 255, 205, 60], GIVE = 18;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function world(L, team) {
  const vox = new Uint8Array(N * N * H), rel = new Int8Array(N * N * H).fill(-1);
  for (const [k, x0, y0, z0, w, h, d] of L.blocks) for (let y = y0; y < y0 + h; y++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) {
    const i = x + MID + N * (z + MID + N * y); if (k === '-') vox[i] = 0; else if (!vox[i]) { vox[i] = k === 'B' ? 2 : 1; if (k === 'B') rel[i] = y - y0; }
  }
  const amt = () => [0, 0, 0, 0], goals = L.goals.map((g, i) => ({ id: i, type: g.type, name: g.name, x: g.at[0] + MID, y: g.at[1], z: g.at[2] + MID, need: g.need, r: g.type === 'spring' ? 2 : 1, team: g.type === 'dome' ? team : undefined, amt: amt(), owner: -1, done: false, stage: 0 }));
  for (const [x, y, z, d, need, r] of L.bombs || []) goals.push({ id: goals.length, type: 'bomb', name: 'Farbbombe', x: 0, y: 0, z: 0, face: -1, at: [x + MID, y, z + MID, DN.indexOf(d)], need, r, amt: amt(), owner: -1, done: false, stage: 0 });
  const st = [L.start[0] + MID, L.start[1], L.start[2] + MID, DN.indexOf(L.start[3])];
  const bases = [0, 1, 2, 3].map(t => L.base && t === team ? { team: t, x: L.base[0] + MID, y: L.base[1], z: L.base[2] + MID } : { team: t, x: st[0], y: st[1] + 1, z: st[2], start: st });
  const W = finishWorld(rng(7), { vox, rel, goals, bases }, { id: 'level', name: L.title, tint: [1, 1, 1], shore: -3, tip: '', tide: '' });
  W.level = L; W.low.fill(0); W.lows = []; if (L.flood) { for (let f = 0; f < W.nF; f++) if (W.c[f * 3 + 1] < L.flood[2]) { W.low[f] = 1; W.lows.push(f); } W.lows.sort((a, b) => W.c[a * 3 + 1] - W.c[b * 3 + 1]); }
  return W;
}

class Solo extends Game {
  constructor(L, team, role) {
    super({ world: world(L, team), team, role: L.role || role || 'all', comp: [[], [], [], []], rules: { teamSize: 1 } });
    const W = this.W, h = this.human, f = W.at(L.start[0] + MID, L.start[1], L.start[2] + MID, DN.indexOf(L.start[3]));
    this.L = L; this.time = 0; this.ink = 0; this.falls = 0; this.won = false; this.endT = 0; this.wave = L.flood ? -L.flood[0] : 0; this.tipAt = -1; this.tipT = 0;
    const spot = ([x, y, z, d]) => { const f = W.at(x + MID, y, z + MID, DN.indexOf(d)); if (f < 0) throw new Error(`${L.id}: Feld ${[x, y, z, d]} liegt nicht frei`); return f; };
    const scale = L.role ? 1 : h.cap / 52; this.pots = (L.pots || []).map(p => ({ face: spot(p), v: Math.round(p[4] * scale), used: false })); this.pearls = (L.pearls || []).map(p => ({ face: spot(p), used: false }));
    for (const o of L.paint || []) if (o[0] === 'b') this.box(o); else this.line(o); this.relink();
    h.tank = Math.round(h.cap * (L.tank || 1)); this.place(h, f, DIRS[DN.indexOf(L.start[4])]); this.save(h);
    for (const g of W.goals) if (g.at) this.setBomb(g, W.at(...g.at));
    this.events = [];
  }
  // ---------- Vorbemalte Flächen ----------
  dab(q, f, t, l, a) { if (l) { if (a >= 128 || (this.amt[q] < 128 && a > this.amt[q])) this.put(q, f, t, a, l); } else if (this.amt[q] > 255 - a) this.put(q, f, 255 - a ? this.own[q] : -1, 255 - a, this.lev[q]); }
  box([, x0, y0, z0, x1, y1, z1, dirs, k, l]) {
    const W = this.W, lo = [x0 + MID, y0, z0 + MID], hi = [x1 + MID, y1, z1 + MID], t = (this.human.team + k) % NT;
    for (let f = 0; f < W.nF; f++) {
      const d = W.dir[f], n = d >> 1; if (W.base[f] >= 0 || (dirs !== '*' && !dirs.includes(DN[d]))) continue; const c = W.c[f * 3 + n]; if (c < lo[n] || c > hi[n]) continue;
      let far = false; for (let i = 0; i < 3; i++) if (i !== n && (W.c[f * 3 + i] + 0.7 < lo[i] || W.c[f * 3 + i] - 0.7 > hi[i])) far = true; if (far) continue;
      for (let q = f * SS; q < f * SS + SS; q++) {
        let m = 9; for (let i = 0; i < 3; i++) if (i !== n) m = Math.min(m, W.sp[q * 3 + i] - lo[i], hi[i] - W.sp[q * 3 + i]);
        m += (noise3(W.sp[q * 3] * 1.7, W.sp[q * 3 + 1] * 1.7, W.sp[q * 3 + 2] * 1.7) - 0.5) * 0.3; const a = Math.max(0, Math.min(255, (m / 0.16 + 0.5) * 255)) | 0; if (a) this.dab(q, f, t, l, a);
      }
    }
  }
  line([, x, y, z, d, head, way, k, l]) {
    const W = this.W, t = (this.human.team + k) % NT, stack = []; let f = W.at(x + MID, y, z + MID, DN.indexOf(d)), e = TANG[W.dir[f]].indexOf(DN.indexOf(head));
    const half = (f, e) => { if (W.base[f] >= 0) return; for (let i = 0; i <= 4; i++) for (let j = -4; j <= 4; j++) { const u = e < 2 ? 4 + (e ? -i : i) : 4 + j, v = e < 2 ? 4 + j : 4 + (e === 3 ? -i : i); this.dab(f * SS + v * S + u, f, t, l, SOFT[Math.abs(j)]); } };
    for (const [, c, n] of way.matchAll(/([FLR[\]])(\d*)/g)) {
      if (c === '[') stack.push([f, e]); else if (c === ']') [f, e] = stack.pop();
      else if (c !== 'F') { const D = W.dir[f], r = cross(DIRS[TANG[D][e]], DIRS[D]).map(v => c === 'R' ? v : -v); e = TANG[D].findIndex(q => DIRS[q].every((v, i) => v === r[i] || v === r[i] + 0)); half(f, e); half(f, e ^ 1); }
      else for (let i = +n || 1; i--;) { const g = W.nb[f * 4 + e]; if (g < 0) throw new Error(`${W.level.id}: Linie endet im Wasser`); half(f, e); const m = W.rev[f * 4 + e]; half(g, m); f = g; e = m ^ 1; }
    }
    this.lineEnd = f;
  }
  // ---------- Ablauf ----------
  get phase() { return this.over ? null : this.ph; }
  get warn() { return 10; }
  get alarm() { return !this.over && !this.won && this.ph && this.W.level.rain && this.ph.kind === 'calm' ? { id: 'rain', kind: 'rain' } : null; }
  get sea() { const F = this.W.level.flood; return F ? EBB + Math.max(0, Math.min(F[2] - EBB, (this.wave || 0) * F[1])) : EBB; }
  get tideIn() { return 999; }
  get gems() { return this.pearls.filter(p => p.used).length; }
  nextPhase() {
    const L = this.W.level, wet = !!L.rain && !!this.ph && this.ph.kind === 'calm'; this.pi = 0; this.ph = { id: 'level', kind: L.heat ? 'heat' : wet ? 'rain' : 'calm', title: L.title, text: L.text };
    this.left = this.dur = L.rain ? L.rain[wet ? 1 : 0] : 1e9; this.hot = [0, 0, 0, 0]; if (wet) this.startRain(this.ph);
  }
  need(g) { return g.need; }
  accepts(g, t) { return this.over || this.won || t !== this.human.team || (g.type === 'bomb' && g.face < 0) ? 0 : Math.max(0, g.need - g.amt[t]); }
  setBomb(g, f) { // Bomben kleben hier auch an Wänden und Decken
    const W = this.W; if (g.face === f) return; if (g.face >= 0) { W.walk[g.face] = 1; for (const p of g.pad) W.padOf[p] = -1; } g.face = f; g.pad = []; if (f < 0) return;
    const d = W.dir[f]; for (let p = 0; p < W.nF; p++) if (p !== f && W.dir[p] === d && W.walk[p] && W.padOf[p] < 0) { const v = [0, 1, 2].map(i => Math.abs(W.c[p * 3 + i] - W.c[f * 3 + i])); if (v[d >> 1] < 0.1 && Math.max(...v) <= 2.1) g.pad.push(p); }
    for (const p of g.pad) W.padOf[p] = g.id; W.walk[f] = 0; g.dir = d; g.x = W.c[f * 3]; g.y = W.c[f * 3 + 1]; g.z = W.c[f * 3 + 2];
  }
  brush(s) { const c = super.brush(s); this.ink += c; return c; }
  actOn(s, dt) {
    const g = this.W.goals[this.W.padOf[s.face]], room = g ? this.accepts(g, s.team) : 0; if (room <= 0 || s.tank <= 0) return;
    const v = Math.min(s.tank, GIVE * dt, room); s.tank -= v; g.amt[s.team] += v; s.giving = 1; if (g.amt[s.team] < g.need - 0.01) return;
    if (g.type === 'bomb') { this.burst(g, s.team, g.r, 2, true); this.setBomb(g, -1); return; }
    g.owner = s.team; g.done = true; this.emit('done', { g }); if (this.W.goals.every(o => o.type === 'bomb' || o.done)) { this.won = true; this.endT = 1.6; this.burst(g, s.team, 8, 2, true); this.emit('won', {}); }
  }
  place(s, f, h) { const W = this.W, n = DIRS[W.dir[f]]; s.face = f; for (let i = 0; i < 3; i++) s.p[i] = W.c[f * 3 + i]; if (h && !n.some((v, i) => v * h[i])) s.h = h.slice(); else s.h = DIRS[TANG[W.dir[f]][0]].slice(); }
  save(s) { this.stop = { face: s.face, tank: s.tank, h: s.h.slice() }; }
  back(why) { // zurück zum letzten Farbtopf, bei Flut mit etwas Vorsprung
    const s = this.human, C = this.stop, F = this.W.level.flood; if (this.over || this.won) return; this.falls++; this.emit(why === 'flood' ? 'swept' : 'port', { s });
    if (F) { const y = this.W.c[C.face * 3 + 1] - 3.5 - EBB; this.wave = Math.min(this.wave, y > 0 ? y / F[1] : -F[0]); this.level = this.sea; }
    s.port = 0; s.wish = null; s.act = false; s.slow = s.blocked = 0; s.tank = C.tank; this.place(s, C.face, C.h); this.emit('ported', { s });
  }
  startPort(s) { if (this.W.level.base) super.startPort(s); else this.back('port'); } // mit Basis wie im großen Spiel: Der Rückteleport dauert länger als der Weg
  callHelp() {}
  sweep() { this.back('flood'); }
  touch(s, f, r) { const c = this.W.c; return Math.hypot(c[f * 3] - s.p[0], c[f * 3 + 1] - s.p[1], c[f * 3 + 2] - s.p[2]) < r; }
  step(dt) {
    if (this.over) return; const s = this.human; this.t += dt; if (this.won) { if ((this.endT -= dt) <= 0) { this.over = true; this.total = this.count.map(Math.round); this.emit('over', {}); return; } s.wish = null; s.act = false; }
    else if (this.time > 0 || s.moving) { this.time += dt; if (this.W.level.flood) this.wave += dt; if (this.W.level.rain) this.left -= dt; }
    if (this.ph.kind === 'rain') this.rain(); this.tide(); if (this.left <= 0) this.nextPhase();
    this.connT -= dt; if (this.connT <= 0) { this.connT = 0.4; this.connect(); }
    this.stepSnail(s, dt);
    for (const p of this.pearls) if (!p.used && this.touch(s, p.face, 1.1)) { p.used = true; this.emit('pearl', { face: p.face }); }
    for (const p of this.pots) if (!p.used && s.tank < s.cap - 0.5 && this.touch(s, p.face, 1.1)) { p.used = true; s.tank = Math.min(s.cap, s.tank + p.v); this.save(s); this.emit('pot', { face: p.face, v: p.v }); }
    this.animate(dt); this.tipT -= dt; const T = this.W.level.tips; for (let i = 0; i < T.length; i++) { const [x, y, z, r] = T[i]; if (i !== this.tipAt && Math.hypot(x + MID - s.p[0], y - s.p[1], z + MID - s.p[2]) < r && i > this.tipAt) { this.tipAt = i; this.tipT = 14; } }
  }
  // ---------- Texte ----------
  get tip() { return this.tipAt >= 0 && this.tipT > 0 ? this.W.level.tips[this.tipAt][4] : ''; }
  hint() { // Tasten stehen in eckigen Klammern
    const h = this.human, g = this.W.goals[this.W.padOf[h.face]], base = this.W.base[h.face] === h.team, refill = this.W.level.base ? h.lk ? 'Auf deiner Spur kommst du gratis zurück zur Basis.' : '[R] bringt dich langsam zurück zur Basis.' : '[R] bringt dich zurück zum letzten Farbtopf.';
    if (this.won) return ''; if (h.port > 0) return `Rückteleport: noch ${Math.ceil(h.port)} s. Bewegen bricht ab.`; if (this.W.level.flood && this.level > 1 && h.p[1] < this.level + 1.6) return 'Das Wasser hat dich gleich! Nach oben!';
    if (g && this.accepts(g, h.team) > 0 && !(h.blocked > 0)) return h.tank > 0.5 ? g.type === 'bomb' ? '[Leertaste] halten: Farbbombe füllen und zünden' : `[Leertaste] halten: ${g.name} füllen` : 'Speicher leer. ' + refill;
    if (h.blocked > 0) return h.bwhy === 'dry' ? 'Zu trocken! Hier geht es nur auf deiner eigenen Spur weiter.' : h.bwhy === 'foreign' ? 'Gesperrt! Zum Übermalen fehlt dir Farbe. ' + refill : 'Zu wenig Farbe für neue Wege. ' + refill;
    if (h.slow > 0) return `Du übermalst eine ${['', 'dünne', 'mittlere', 'dicke'][h.wallLev || 1]} fremde Spur. Das kostet ${this.R.over[h.wallLev || 1]}-mal so viel Farbe.`;
    if (h.tank < 1 && !h.lk && !base) return 'Speicher leer. ' + refill; return this.tip;
  }
  result() { const [k, max] = this.W.level.star, v = k === 'ink' ? this.ink : this.time; return { stars: [true, this.gems === this.pearls.length, v <= max], ink: Math.round(this.ink), time: Math.round(this.time), gems: this.gems }; }
}
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const goalText = L => L.star[0] === 'ink' ? `Höchstens ${L.star[1]} Farbe vermalen` : `In höchstens ${clock(L.star[1])} Minuten schaffen`;
const api = { LEVELS, Solo, world, clock, goalText, DN };
if (typeof module !== 'undefined' && module.exports) module.exports = api; root.Kampagne = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
