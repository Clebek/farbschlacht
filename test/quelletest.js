// Spielt alle Level der Hauptkampagne automatisch durch: node test/quelletest.js [level]
// Prüft, dass jedes Level zu schaffen und jede Perle erreichbar ist, und nennt Farbe und Zeit für den dritten Stern.
const { Quelle, LEVELS } = require('../quelle.js'), Sim = require('../sim.js'), { DIRS, TANG } = Sim, DT = 1 / 60;
// p Farbtopf, d Tropfen, o Perle, B Bauteil betreten, g Ziel (füllen oder ankommen), h eigener Brunnen, t Wächterin n eine Falle stellen, m Gefangene n, s Schalter n, c zu Schnecke n wechseln, w n Sekunden warten
const ROUTE = {
  tropfen: 'p0 p1 g1', umweg: 'p0 p1 p3 g0', strich: null, ruine: 'p0 p1 p2 p3 g0', kreuz: 'p0 p1 p2 p3 g0', flutturm: 'p0 p1 p2 g0',
  wache: 'p0 p1 p2 p3 p4 g0', falle: 't0 h p0 t1 g0', zoll: 'g0 h g0 h g0 h g0 h g0', steine: 'p0 B0 p1 B1 p3 B2 g0', raeder: 'p0 B0 p1 B1 p2 g0', uhrwerk: 'p0 p1 B0 p2 B1 g0',
  kaefig: 'p0 m1 s0 c1 s1 c0 p1 c1 p1 g0 c0 g0', bande: 'm1 p0 s0 m2 p1 c1 p0 p1 m3 p2 c3 s1 c0 s2 c1 g0 c2 g0 c3 g0 c0 g0', grauer: 'p1 g0 p1 g1 p0 g2 p1 g0 g1 g2 p0 g0 g1 g2' };
const FULL = { // alle Perlen und das Ziel in einem Durchlauf, dabei wird Farbe verschwendet
  tropfen: 'p0 o0 p1 o1 o2 g1', umweg: 'p0 o0 o1 p1 p3 o2 p4 g0', strich: 'd0 d1 o0 d4 o1 d3 o2 d2 g0', ruine: 'o0 p0 o1 p1 p2 o2 p3 g0', kreuz: 'p0 p1 o1 p2 o0 p3 o2 g0', flutturm: 'o0 p0 p1 o1 p2 o2 g0',
  wache: 'o0 p0 o1 p1 p2 p3 o2 p4 g0', falle: 'o1 t0 h o2 p0 o0 t1 g0', zoll: 'o0 g0 o1 o2 h g0 h g0 h g0 h g0', steine: 'o0 p0 B0 p1 o1 B1 o2 p3 B2 g0', raeder: 'p0 o1 B0 o0 o2 p1 B1 p2 g0', uhrwerk: 'p0 o0 p1 B0 p2 o1 o2 B1 g0',
  kaefig: 'o0 p0 m1 s0 c1 o1 s1 c0 p1 c1 p1 o2 g0 c0 g0', bande: 'o0 o1 m1 p0 s0 m2 p1 c1 p0 p1 m3 p2 c3 s1 c0 o2 s2 c1 g0 c2 g0 c3 g0 c0 g0', grauer: 'o0 o2 o1 p1 g0 p1 g1 p0 g2 p1 g0 g1 g2 p0 g0 g1 g2' };
function follow(G, s, P, i) {
  const W = G.W, f = P[i], g = P[i + 1]; let k = 0; while (k < 4 && W.nb[f * 4 + k] !== g) k++; if (k > 3) return null; const T = TANG[W.dir[f]], t = DIRS[T[k]], e = k < 2 ? DIRS[T[2]] : DIRS[T[0]], S = Sim.S; let sum = 0, n = 0, bd = 9, free = 0;
  for (let j = 0; j < S; j++) { const q = f * S * S + (k === 0 ? j * S + S - 1 : k === 1 ? j * S : k === 2 ? (S - 1) * S + j : j), x = j / (S - 1) - 0.5, o = G.amt[q] >= 128 ? G.own[q] : -1; if (o === s.team) { sum += x; n++; } else if (o < 0 && Math.abs(x) < bd) { bd = Math.abs(x); free = x; } }
  const x = Math.max(-0.42, Math.min(0.42, n ? sum / n : bd < 9 ? free : 0)), w = [0, 1, 2].map(a => W.c[f * 3 + a] + t[a] * 0.56 + e[a] * x - s.p[a]); return Math.hypot(...w) < 0.03 ? t.slice() : w;
}
const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function danger(G, s, P, i) { // Kommt gleich eine Wächterin oder ein Wasserstrahl?
  for (const f of P.slice(i + 1, i + 4)) { const c = G.spotAt(f); for (const g of G.guards) if (!g.stuck && D(G.pos(s), c) < D(G.pos(g), G.pos(s)) + 9) { const n = g.loop.length; for (let j = -1; j < 5; j++) if (D(G.spotAt(g.loop[(g.li + j + n) % n]), c) < 1.3) return true; } }
  const inside = (j, p) => p.every((v, k) => v > j.lo[k] - 0.4 && v < j.hi[k] + 0.4), here = G.pos(s);
  for (const j of G.jets) { if (inside(j, here) || !P.slice(i + 1, i + 3).some(f => inside(j, G.spotAt(f)))) continue; const T = j.on + j.off, t = (G.clock + j.k) % T; if (t < j.on || t > j.on + 0.25) return true; } return false;
}
function walk(G, goal, log, opt = {}) { // goal: Prüfung für ein Feld
  const s = G.human, W = G.W; let P = null, i = 0, still = 0, left = 0, wait = 0; const falls = G.falls;
  while (!goal(s.face)) {
    if (G.won) return true; if (G.falls !== falls) { log.push('erwischt'); return false; } if (left > (opt.max || 60)) { log.push('Zeit um' + (P ? '' : ', kein Weg')); return false; }
    if (!P || P.indexOf(s.face, Math.max(0, i - 1)) < 0 || still > 1.2) { still = 0; i = 0; if (wait <= 0) { const lv = G.level; G.level = Math.min(lv, 1); const off = G.crew.length > 1 && s.role !== 'scout' ? G.jets.flatMap(j => j.F).filter(f => W.walk[f] && f !== s.face) : []; for (const f of off) W.walk[f] = 0; P = G.plan(s, goal, opt.lam || 3); for (const f of off) W.walk[f] = 1; G.level = lv; wait = 0.15; } }
    wait -= DT; if (P) { const j = P.indexOf(s.face, Math.max(0, i - 1)); if (j >= 0) i = j; if (i >= P.length - 1) P = null; }
    const o = s.p.slice(), hold = P && danger(G, s, P, i); s.wish = P && !hold ? follow(G, s, P, i) : null; if (P && !hold && !s.wish) P = null; s.thick = !!opt.thick; G.step(DT); if (P && !hold) still = D(o, s.p) < 0.004 ? still + DT : 0; left += DT; if (s.tank < 0.5 && !G.onOwn(s) && still > 1) { log.push('leer'); return false; }
  }
  s.wish = null; s.thick = false; return true;
}
const rest = (G, t) => { for (; t > 0 && !G.over; t -= DT) { G.human.wish = null; G.step(DT); } };
function trap(G, n, log) { // dick quer über die Runde malen, weggehen, warten
  const g = G.guards[n], W = G.W, L = g.loop, m = L.length, s = G.human; let best = null, bc = 1e9;
  for (let j = 3; j < m - 3; j++) { if (D(W.c.subarray(L[j] * 3), W.c.subarray(g.home * 3)) < 4) continue; const f = L[j], k = [0, 1, 2, 3].find(k => W.nb[f * 4 + k] === L[(j + 1) % m]), b = [0, 1, 2, 3].find(k => W.nb[f * 4 + k] === L[(j + m - 1) % m]); if (b !== (k ^ 1)) continue; const e = k < 2 ? 2 : 0, p = W.nb[f * 4 + e], q = W.nb[f * 4 + (e ^ 1)]; if (p < 0 || q < 0 || !W.walk[p] || !W.walk[q]) continue; for (const [a, z] of [[p, q], [q, p]]) { const w = G.plan(s, a, 1); if (w && w.paint < bc) { bc = w.paint; best = [a, f, z]; } } }
  if (!best) return false; const [a, f, z] = best, near = () => { const j = L.indexOf(f), d = ((j - g.li) % m + m) % m; return d; };
  if (!walk(G, x => x === a, log)) return false; let t = 0;
  while (!g.stuck && t < 90) { while (near() < m - 4 && t < 90) { rest(G, DT); t += DT; } const T0 = t; while (near() > 9 && t < 90) { for (const x of [f, z, f, a]) { if (near() < 8) break; const W2 = G.W, c = W2.c; for (let q = 0; q < 60 && s.face !== x; q++) { const P = [s.face, x]; s.thick = true; s.wish = follow(G, s, P, 0) || null; G.step(DT); t += DT; if (!s.wish) { const pl = G.plan(s, x, 1); if (!pl) break; s.wish = follow(G, s, pl, 0); } } } }
    if (s.face !== a && s.face !== z) { for (let q = 0; q < 60 && s.face !== a; q++) { s.thick = false; s.wish = follow(G, s, [s.face, a], 0); G.step(DT); t += DT; } } s.thick = false; walk(G, x => D(W.c.subarray(x * 3), W.c.subarray(f * 3)) > 2.4 && G.area[x * 4 + s.team] > 0.3, log, { max: 3, lam: 6 }); for (let q = 0; q < 10 && !g.stuck; q += DT) { rest(G, DT); t += DT; if (g.held < 0.3 && near() > m - 5) break; } if (!g.stuck) { log.push('nochmal'); if (!walk(G, x => x === a, log)) return false; } }
  return g.stuck;
}
function play(L, route = ROUTE[L.id], G = new Quelle(L, 3, 'all')) { // G: laufendes Spiel, zum Beispiel aus dem Browser
  const W = G.W, log = []; let ok = true;
  for (const r of route.split(' ')) {
    if (G.won) break; const k = r[0], n = +r.slice(1) || 0, s = G.human, T0 = G.time; ok = false;
    for (let a = 0; a < 4 && !ok; a++) {
      const fall = G.falls, s = G.human, near = (f, d) => x => D(G.spotAt(x), G.spotAt(f)) < d;
      if (k === 'p') { ok = G.pots[n].used && !L.regrow; if (!ok) { ok = walk(G, x => x === G.pots[n].face, log); if (ok && L.regrow) for (let t = 0; t < L.regrow * 4 && s.tank < s.cap - 1; t += DT) rest(G, DT); ok = ok && (s.tank > s.cap - 2 || G.pots[n].used); } }
      else if (k === 'd') ok = G.drops[n].used || walk(G, x => x === G.drops[n].face, log); else if (k === 'o') ok = G.pearls[n].used || walk(G, x => x === G.pearls[n].face, log);
      else if (k === 'B') ok = walk(G, x => W.bodyOf[x] === n, log); else if (k === 'h') { ok = walk(G, x => W.base[x] === s.team, log, { lam: 4, max: 40 }); if (!ok && G.falls === fall) { G.startPort(s); while (s.port > 0) rest(G, DT); ok = true; } while (s.tank < s.cap - 0.1) rest(G, DT); }
      else if (k === 't') ok = trap(G, n, log); else if (k === 'm') ok = walk(G, x => near(G.crew[n].face, 1.3)(x), log) && G.crew[n].free; else if (k === 's') { ok = walk(G, x => x === G.plates[n].face, log); rest(G, 0.1); } else if (k === 'c') { G.swap(n); ok = G.human === G.crew[n]; } else if (k === 'w') { rest(G, n); ok = true; }
      else { const g = W.goals[n]; ok = g.done || walk(G, x => W.padOf[x] === g.id, log); if (ok && !g.reach && !g.done) { while (s.tank > 0.01 && G.accepts(g, s.team) > 0) { s.wish = null; s.act = true; G.step(DT); } s.act = false; } rest(G, 0.1); }
      if (G.won) ok = true; if (!ok && G.falls === fall && k !== 't') break;
    }
    log.push(`${r}${ok ? '' : ' scheitert'} (${Math.round(G.human.tank)}, ${Math.round(G.time - T0)} s)`); if (!ok) break;
  }
  if (G.won) while (!G.over) G.step(DT); return { G, log };
}
function tour(L) { // Ein Strich: beste Reihenfolge der Tropfen
  const G = new Quelle(L, 3, 'all'), s = G.human, n = L.drops.length, at = f => { G.place(s, f, null); }, cost = (a, t) => { at(a); return G.plan(s, t, 1.5).paint; }, start = s.face, F = G.drops.map(d => d.face), pad = f => G.W.padOf[f] >= 0;
  const c = F.map(a => F.map(b => a === b ? 0 : cost(a, b))), c0 = F.map(b => cost(start, b)), ce = F.map(a => cost(a, pad)), all = []; const go = (p, v) => { if (p.length === n) return all.push([v + ce[p[n - 1]], p]); for (let i = 0; i < n; i++) if (!p.includes(i)) go([...p, i], v + (p.length ? c[p[p.length - 1]][i] : c0[i])); }; go([], 0); all.sort((a, b) => a[0] - b[0]); return all;
}
module.exports = { play, walk, tour, ROUTE, LEVELS };
if (typeof process !== 'undefined' && require.main === module) {
  let bad = 0; for (const L of LEVELS) { if (process.argv[2] && process.argv[2] !== L.id) continue; let route = ROUTE[L.id];
    if (!route) { const all = tour(L); console.log(`        Wege: bester ${all[0][0].toFixed(1)}, Hälfte unter ${all[all.length >> 1][0].toFixed(1)}, Startfarbe ${L.ink} schafft ${all.filter(a => a[0] < L.ink).length} von ${all.length}`); route = all[0][1].map(i => 'd' + i).join(' ') + ' g0'; }
    const { G, log } = play(L, route), r = G.result(), k = L.star[0]; if (!G.won) bad++; const v = r[k]; console.log(`${L.id.padEnd(9)} ${G.won ? 'geschafft' : 'NICHT geschafft'}  Farbe ${r.ink}  Zeit ${r.time} s  Stern ${v}/${L.star[1]}${v > L.star[1] ? ' verfehlt' : ''}  Felder ${G.W.nF}  ${log.join(', ')}`);
    { const T = require('./kampagnentest.js'), { G, log } = play(L, FULL[L.id], T.spill(new Quelle(L, 3, 'all'), T.SPILL)); if (!G.won || G.gems < G.pearls.length) { bad++; console.log('        Alle Perlen in einem Durchlauf: NICHT geschafft', log.join(', ')); } else console.log('        Alle Perlen in einem Durchlauf: geschafft'); }
    if (!L.base && !require('./kampagnentest.js').rewinds(new Quelle(L, 3, 'all'))) { bad++; console.log('        [R] lässt die Spur stehen'); }
    const g = new Quelle(L, 3, 'all'), s = g.human, W = g.W, reach = new Set([s.face]), q = [s.face], S = [...W.bodies.map(b => b.stops).flat()]; for (let i = 0; i < q.length; i++) { const add = x => { if (x >= 0 && W.walk[x] && !reach.has(x)) { reach.add(x); q.push(x); } }; for (let k = 0; k < 4; k++) add(W.nb[q[i] * 4 + k]); for (const st of S) for (const [e, n] of st.edits) if (e >> 2 === q[i]) add(n); }
    for (const [n, l] of [['Perle', g.pearls], ['Eimer', g.pots], ['Schalter', g.plates]]) l.forEach((p, i) => { if (!reach.has(p.face)) { bad++; console.log(`        ${n} ${i} nicht erreichbar`); } });
  }
  console.log(bad ? `${bad} Probleme` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
}
