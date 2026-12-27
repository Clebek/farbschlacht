// Gibt dasselbe aus wie Program.cs, aber aus der Browser-Fassung. node vergleich.js welt | partie [run] | kampagne
const S = require('../../sim.js'), r = Math.round, hash = v => { let h = 2166136261; for (const x of v) h = Math.imul(h ^ (r(x * 1000) | 0), 16777619); return h >>> 0; }, [, , cmd = 'partie', run = 0] = process.argv, karte = process.env.KARTE || 'insel';
if (cmd === 'welt') { const W = S.buildWorld(7, karte); console.log(`${W.nF} F ${hash(W.F.flat())} C ${hash(W.c)} Nb ${hash(W.nb)} Kind ${hash(W.kind)} Walk ${hash(W.walk)} Deco ${hash(W.deco)} Sky ${hash(W.sky)} Rad ${hash(W.rad)} Pad ${hash(W.padOf)} Dist ${hash(W.dist.flatMap(d => [...d]))} Spots ${hash(W.spots)} Lows ${hash(W.lows)} Wash ${hash(W.wash.flat())} Sp ${hash(W.sp)}`); }
else if (cmd === 'kampagne') { // jedes Level mit jeder Schnecke, gesteuert von einer festen Zufallsfolge
  const K = require('../../kampagne.js'); for (const L of K.LEVELS) for (const role of L.role ? [L.role] : Object.keys(S.ROLES)) {
    const g = new K.Solo(L, 3, role), h = g.human, z = S.rng(5), line = () => `${L.id} ${role} ${g.t.toFixed(2)} ${g.count.map(r)} ${hash([...h.p, h.tank, g.ink, g.time, g.level])} ${hash(g.amt)} Funde ${g.pots.filter(p => p.used).length} ${g.gems} Sprünge ${g.falls} Bomben ${g.W.goals.filter(o => o.type === 'bomb' && o.face < 0).length} ${g.won} ${hash(Buffer.from(g.hint(), 'utf16le'))}`; console.log(line());
    for (let i = 1; i <= 5400; i++) { if (i % 30 === 1) { const T = S.TANG[g.W.dir[h.face]], a = z() * 6.283, c = Math.cos(a), s = Math.sin(a); h.wish = [0, 1, 2].map(k => S.DIRS[T[0]][k] * c + S.DIRS[T[2]][k] * s); h.thick = z() < 0.2; h.act = z() < 0.7; if (z() < 0.02) g.startPort(h); } if (i % 900 === 0) { const f = g.pots.concat(g.W.goals.map(o => ({ face: o.pad[0] }))).filter(o => o.face >= 0); g.place(h, f[(i / 900 | 0) % f.length].face, null); } g.mark(); g.step(1 / 60); g.events.length = 0; if (i % 600 === 0) console.log(line()); }
  }
}
else {
  const line = g => `${g.t.toFixed(2)} ${g.pi} ${g.score} ${g.count.map(r)} ${hash(g.snails.flatMap(s => [...s.p, s.tank]))} ${g.snails.map(s => s.mode).join('/')}`;
  const g = new S.Game({ seed: 7, run: +run, team: -1, rules: { map: karte } }), t0 = performance.now(); let n = 0, top = 0, next = 0;
  while (!g.over && g.t < 1500) { const a = performance.now(); g.mark(); g.step(1 / 60); top = Math.max(top, performance.now() - a); n++; g.events.length = 0; g.dirty.clear(); if (g.t >= next) { next += 10; console.log(line(g)); } }
  console.log('Ende ' + line(g) + ' Sieger ' + g.ranking()[0]); console.error(`${n} Schritte, ${((performance.now() - t0) / n).toFixed(3)} ms je Schritt, längster ${top.toFixed(1)} ms`);
}
