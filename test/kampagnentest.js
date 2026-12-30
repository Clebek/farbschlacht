// Spielt alle Level der Kampagne automatisch durch: node test/kampagnentest.js [level] [rolle]
// Prüft, dass jedes Level zu schaffen und jede Perle erreichbar ist, und nennt Farbe und Zeit für den dritten Stern.
const { Solo } = require('../kampagne.js'), Sim = require('../sim.js'), LEVELS = require('../level.js'), { DIRS, TANG } = Sim, DT = 1 / 60;
const ROUTE = { // Reihenfolge der Anlaufpunkte: p Farbtopf, b Bombe, g Ziel, o Perle, h Basis; ein Kleinbuchstabe t davor heißt: dabei dick malen
  brunnen: ['o0', 'o1', 'o2', 'h', 'o2', 'o3', 'h', 'o4', 'o3'], waende: ['o0', 'o1', 'o2', 'h', 'o3', 'o4', 'h', 'o3', 'o4'], sperre: ['g', 'h', 'g', 'h', 'g'], duell: ['g', 'h', 'g', 'h', 'g', 'h', 'g', 'h', 'g', 'h', 'g'],
  ziele: ['g0', 'h', 'b0', 'h', 'g3', 'h', 'g3', 'h', 'g1', 'h', 'g2'], mischen: ['g', 'h', 'g', 'h', 'g', 'w'],
  spur: ['g', 'h', 'g'], kopf: ['p0', 'p1', 'g'], flut: ['p0', 'p1', 'g'], fremd: ['p0', 'p1', 'g'], bombe: ['b0', 'b1', 'p0', 'b2', 'p1', 'g'],
  fracht: ['p0', 'g', 'h', 'g', 'h', 'g', 'h', 'g'], regen: ['tg', 'h', 'tg', 'h', 'tg', 'h', 'tg', 'h', 'tg'], hitze: ['g'], turm: ['p0', 'b0', 'p1', 'g', 'h', 'g', 'h', 'g', 'h', 'g', 'h', 'g', 'h', 'g'] };
const FULL = { // alle Perlen und das Ziel in einem Durchlauf, dabei wird Farbe verschwendet
  spur: 'o0 o1 o2 g h g', kopf: 'o0 o1 p0 p1 o2 g', flut: 'o0 p0 p1 o2 o1 g', fremd: 'o0 o1 p0 p1 p2 o2 g', bombe: 'b0 b1 p0 o0 o1 b2 p1 o2 g', fracht: 'o0 p0 o1 g h o2 g h g h g', regen: 'o0 o1 tg h o2 tg h tg h tg h tg h tg h tg', turm: 'p0 b0 o1 p1 o0 g h o2 g h g h g h g h g h g', hitze: 'o0 o1 o2 g' }, SPILL = 0.15;
function follow(G, s, P, i) { // von Kante zu Kante, möglichst auf der eigenen Spur
  const W = G.W, f = P[i], g = P[i + 1]; let k = 0; while (k < 4 && W.nb[f * 4 + k] !== g) k++; const T = TANG[W.dir[f]], t = DIRS[T[k]], e = k < 2 ? DIRS[T[2]] : DIRS[T[0]], S = Sim.S; let sum = 0, n = 0, bd = 9, free = 0;
  for (let j = 0; j < S; j++) { const q = f * S * S + (k === 0 ? j * S + S - 1 : k === 1 ? j * S : k === 2 ? (S - 1) * S + j : j), x = j / (S - 1) - 0.5, o = G.amt[q] >= 128 ? G.own[q] : -1; if (o === s.team) { sum += x; n++; } else if (o < 0 && Math.abs(x) < bd) { bd = Math.abs(x); free = x; } }
  const x = Math.max(-0.42, Math.min(0.42, n ? sum / n : bd < 9 ? free : 0)), w = [0, 1, 2].map(a => W.c[f * 3 + a] + t[a] * 0.56 + e[a] * x - s.p[a]); return Math.hypot(...w) < 0.03 ? t.slice() : w;
}
function walk(G, target, log, lam = 1.5, thick = false) { // target: Feld oder Menge von Feldern
  const s = G.human, all = [].concat(target); let left = 0, P = null, i = 0, still = 0, tries = 0; const falls = G.falls;
  while (!all.includes(s.face)) {
    if (G.over || G.lost || G.t > 600) return false; if (G.rival && s.blocked > 0 && s.tank < 2) return false; if (G.falls !== falls) return false;
    if (!P || !P.includes(s.face, Math.max(0, i - 1)) || still > 1.2) { if (++tries > 60) return false; still = 0; i = 0; const lv = G.level; G.level = Math.min(lv, 1); P = G.plan(s, all.length > 1 ? f => all.includes(f) : all[0], lam); G.level = lv; if (!P) { log.push('kein Weg'); return false; } }
    const j = P.indexOf(s.face, Math.max(0, i - 1)); if (j >= 0) i = j; if (i >= P.length - 1) { P = null; continue; }
    const o = s.p.slice(); s.wish = follow(G, s, P, i); s.thick = thick && G.W.sky[s.face] > 0; G.step(DT); still = Math.hypot(...o.map((v, k) => v - s.p[k])) < 0.004 ? still + DT : 0; left += DT; if (left > 90) return false;
    if (s.tank < 0.5 && !G.onOwn(s) && still > 1) return false;
  }
  s.wish = null; return true;
}
const spill = (G, w) => { if (w) { const b = G.brush; G.brush = s => { const c = b.call(G, s); if (s.human || (G.crew && G.crew.includes(s))) s.tank = Math.max(0, s.tank - c * w); return c; }; } return G; };
function play(L, role, route, lam, slow = 1, waste = 0) { // slow: so viele Sekunden zögert man vor jedem Weg, waste: Anteil Farbe, den man zusätzlich verschwendet
  const G = spill(new Solo(L, 3, role), waste), s = G.human, log = []; const wait = t => { s.wish = null; for (; t > 0; t -= DT) G.step(DT); };
  for (const r of route) {
    if (G.won || G.lost) break; if (G.rival) wait(slow); const thick = r[0] === 't', k = thick ? r[1] : r[0], n = +r.slice(thick ? 2 : 1), W = G.W; let ok;
    if (k === 'p') ok = G.pots[n].used || walk(G, G.pots[n].face, log, lam); else if (k === 'o') { if (!G.pearls[n].used) walk(G, G.pearls[n].face, log, lam); ok = G.pearls[n].used; }
    else if (k === 'h') { ok = walk(G, W.bases[s.team].spawn, log, 40); if (!ok) { log.push('Teleport'); s.wish = null; if (G.rival) wait(3 * slow); G.startPort(s); while (s.port > 0 && !G.over) G.step(DT); ok = W.base[s.face] === s.team; } while (ok && !G.over && s.tank < s.cap - 0.1) G.step(DT); }
    else { if (k === 'w') { wait(60); ok = G.won; log.push('gewartet'); continue; } const g = k === 'g' ? W.goals[n || 0] : W.goals.filter(x => x.type === 'bomb')[n]; ok = walk(G, g.pad.slice(), log, lam, thick); if (ok) { s.act = true; while (!G.over && s.tank > 0.01 && G.accepts(g, s.team) > 0) G.step(DT); s.act = false; if (k === 'b') { ok = g.face < 0; wait(1); } } }
    log.push(`${r}${ok ? '' : ' scheitert'} (${Math.round(s.tank)})`); if (!ok && !'gho'.includes(k)) break;
  }
  return { G, log };
}
function rewinds(G) { // [R] löscht alles seit dem letzten Halt: Farbe, Spur und Ziele stehen wieder wie dort
  const s = G.human, W = G.W, shot = () => JSON.stringify([G.own, G.amt, G.lev].map(a => Buffer.from(a.buffer).toString('base64')).concat(W.goals.map(g => [g.amt, g.done, g.face]), Math.round(s.tank * 10), s.face)), a = shot(), n = G.own.reduce((x, t) => x + (t === s.team), 0);
  G.pots.forEach(p => { p.used = true; });
  for (let i = 0; i < 24; i++) { s.wish = s.h.slice(); G.step(DT); } const grew = G.own.reduce((x, t) => x + (t === s.team), 0) > n; s.wish = null; G.back('port'); return grew && shot() === a;
}
module.exports = { play, rewinds, spill, SPILL, walk, ROUTE, LEVELS };
if (require.main === module) {
  let bad = 0; for (const L of LEVELS) { if (process.argv[2] && process.argv[2] !== L.id) continue;
    for (const role of L.role ? [L.role] : ['all', 'tank', 'scout', 'mason']) { const { G, log } = play(L, role, ROUTE[L.id], L.star && L.star[0] === 'ink' ? 3 : 1.5), r = G.result(); if (!G.won) bad++; console.log(`${L.id.padEnd(7)} ${role.padEnd(6)} ${G.won ? 'geschafft' : 'NICHT geschafft'}  Farbe ${r.ink}  Zeit ${r.time} s  Felder ${G.W.nF}  ${log.join(', ')}`); }
    if (FULL[L.id]) { const { G, log } = play(L, L.role || 'all', FULL[L.id].split(' '), 3, 1, SPILL); if (!G.won || G.gems < G.pearls.length) { bad++; console.log('        Alle Perlen in einem Durchlauf: NICHT geschafft', log.join(', ')); } else console.log('        Alle Perlen in einem Durchlauf: geschafft'); }
    if (!L.base && !L.heat && !rewinds(new Solo(L, 3, L.role || 'all'))) { bad++; console.log('        [R] lässt die Spur stehen'); }
    // Perlen: jede einzeln mit vollem Speicher vom Start oder von einem Farbtopf aus erreichbar?
    const G = new Solo(L, 3, L.role || 'all'); console.log('        Perlen:', G.pearls.map((p, i) => { const s = G.human, P = [L.heat ? [s.face] : [s.face, ...G.pots.map(q => q.face), ...G.W.goals.filter(g => g.type !== 'bomb').map(g => g.pad[0])]].flat().map(f => { G.place(s, f); const w = G.plan(s, p.face, 1.5); return w ? w.paint : 999; }); const m = Math.min(...P); if (m > (L.cap || 60)) bad++; return Math.round(m); }).join(' '));
  }
  console.log(bad ? `${bad} Probleme` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
}
