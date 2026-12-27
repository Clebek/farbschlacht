// Gibt dasselbe aus wie Program.cs, aber aus der Browser-Fassung. node vergleich.js welt | partie [run]
const S = require('../../sim.js'), r = Math.round, hash = v => { let h = 2166136261; for (const x of v) h = Math.imul(h ^ (r(x * 1000) | 0), 16777619); return h >>> 0; }, [, , cmd = 'partie', run = 0] = process.argv, karte = process.env.KARTE || 'insel';
if (cmd === 'welt') { const W = S.buildWorld(7, karte); console.log(`${W.nF} F ${hash(W.F.flat())} C ${hash(W.c)} Nb ${hash(W.nb)} Kind ${hash(W.kind)} Walk ${hash(W.walk)} Deco ${hash(W.deco)} Sky ${hash(W.sky)} Rad ${hash(W.rad)} Pad ${hash(W.padOf)} Dist ${hash(W.dist.flatMap(d => [...d]))} Spots ${hash(W.spots)} Lows ${hash(W.lows)} Wash ${hash(W.wash.flat())} Sp ${hash(W.sp)}`); }
else {
  const line = g => `${g.t.toFixed(2)} ${g.pi} ${g.score} ${g.count.map(r)} ${hash(g.snails.flatMap(s => [...s.p, s.tank]))} ${g.snails.map(s => s.mode).join('/')}`;
  const g = new S.Game({ seed: 7, run: +run, team: -1, rules: { map: karte } }), t0 = performance.now(); let n = 0, top = 0, next = 0;
  while (!g.over && g.t < 1500) { const a = performance.now(); g.mark(); g.step(1 / 60); top = Math.max(top, performance.now() - a); n++; g.events.length = 0; g.dirty.clear(); if (g.t >= next) { next += 10; console.log(line(g)); } }
  console.log('Ende ' + line(g) + ' Sieger ' + g.ranking()[0]); console.error(`${n} Schritte, ${((performance.now() - t0) / n).toFixed(3)} ms je Schritt, längster ${top.toFixed(1)} ms`);
}
