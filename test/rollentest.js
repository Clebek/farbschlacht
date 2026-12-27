// Lässt Teams aus nur einer Rolle gegen gemischte Teams spielen (alle Kerne, je Rolle auf jedem Startplatz gleich oft).
// node test/rollentest.js [Runden] [Rollenwerte-JSON] [Regeln-JSON]; ONLY=scout testet nur eine Rolle, KARTE=atoll eine andere Karte (karten.js)
// SPERRE=1 bemalt zum Finale die ganze Stadt mit dicken fremden Flicken: Das Finale muss trotzdem enden
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads'), S = require('../sim.js'), R = Object.keys(S.ROLES), MIX = ['tank', 'scout', 'mason'];
if (isMainThread) {
  const [a = 3, rj, rl] = process.argv.slice(2), jobs = [], out = [], t0 = Date.now(), only = process.env.ONLY ? process.env.ONLY.split(',') : [...R, 'mix'];
  for (let k = 0; k < +a; k++) for (const r of only) for (let t = 0; t < S.NT; t++) { const c = S.ALL.map(() => MIX); if (r !== 'mix') c[t] = [r, r, r]; else if (t) continue; jobs.push({ c, run: +(process.env.RUN || 0) + k * 7 + t, r, t }); }
  const mean = v => v.reduce((p, c) => p + c, 0) / v.length, se = v => Math.sqrt(mean(v.map(x => (x - mean(v)) ** 2)) / v.length), sum = s => s.reduce((p, c) => p + c, 0), n = require('os').cpus().length;
  let i = 0, left = n; const report = () => {
    console.log(out.length, 'Partien', ((Date.now() - t0) / 1000 | 0) + ' s');
    for (const r of only) { const A = out.filter(x => x.r === r); if (r === 'mix') continue; const st = k => mean(A.map(x => x.st[x.t][k])).toFixed(1);
      console.log(r.padEnd(6), 'Punkte gegen Gemischt', mean(A.map(x => x.s[x.t] / ((sum(x.s) - x.s[x.t]) / (S.NT - 1)) * 100)).toFixed(0), '±' + se(A.map(x => x.s[x.t] / ((sum(x.s) - x.s[x.t]) / (S.NT - 1)) * 100)).toFixed(0), 'Siege', (mean(A.map(x => x.win === x.t ? 1 : 0)) * 100).toFixed(0) + '%', '| fest', st('d'), 'Teleport', st('p'), 'geliefert', st('give'), 'eigene Ziele', st('own'), 'bemalt', st('cov')); }
    const m = k => mean(out.map(x => x[k])).toFixed(1); console.log('Alle: Punkte', mean(out.map(x => sum(x.s) / S.NT)).toFixed(0), 'je Platz', S.ALL.map(t => mean(out.filter(x => x.r === 'mix').map(x => x.s[t])).toFixed(0)).join('/'), 'Mischen', m('mixn'), 'von 4, Leuchtturm', m('light'), 'fest', m('stuck'), 'gerettet', m('resc'), 'Teleport', m('port'), 'hoch oben %', m('high'), 'davon Brücke %', m('deck'), 'Dauer', m('time')); console.log('Unten:', m('low'), '% der Zeit, Perlmuscheln', m('shell'), 'Quelle', m('spring'), 'weggespült', m('swept'), '| Farbbomben gezündet', m('bomb'));
    console.log('Finale: Sieg nach Punkteplatz', S.ALL.map(p => (mean(out.map(x => x.place === p ? 1 : 0)) * 100).toFixed(0) + '%').join(' / '), '| Leuchtturm voll', (mean(out.map(x => x.full ? 1 : 0)) * 100).toFixed(0) + '%', '| Dauer', m('ftime'), 's, längstes', Math.max(...out.map(x => x.ftime)).toFixed(0), 's | geliefert je Team', m('fgain'));
    console.log('Zeit in % je Rolle hoch oben:', R.map(r => r + ' ' + mean(out.map(x => x.hr[r]).filter(v => v >= 0)).toFixed(0)).join(', '));
  };
  for (let w = 0; w < n; w++) { const W = new Worker(__filename, { workerData: { rj } }); W.on('message', m => { if (m.r) out.push(m.r); const j = jobs[i++]; if (j) W.postMessage({ ...j, rules: rl && JSON.parse(rl) }); else { W.terminate(); if (!--left) report(); } }); }
} else {
  if (workerData.rj) { const o = JSON.parse(workerData.rj); for (const k in o) Object.assign(S.ROLES[k], o[k]); }
  parentPort.on('message', j => {
    const g = new S.Game({ seed: 7, run: j.run, team: -1, comp: j.c, rules: { ...j.rules, map: process.env.KARTE || 'insel' } }), W = g.W, st = S.ALL.map(() => ({ d: 0, p: 0, give: 0, own: 0, cov: 0 })); let mixn = 0, light = 0, shell = 0, spring = 0, low = 0, hi = 0, dk = 0, tot = 0, n = 0; const hr = {};
    let fin = null; while (!g.over && g.t < 1500) { if (!fin && g.phase.id === 'final') { if (process.env.SPERRE) for (let f = 0; f < W.nF; f++) if (W.base[f] < 0) for (let q = f * S.SS; q < f * S.SS + S.SS; q++) g.put(q, f, (W.F[f][0] >> 2) + (W.F[f][2] >> 2) & 3, 255, 3); fin = { t: g.t, lead: g.score.indexOf(Math.max(...g.score)), a: g.W.goals[0].amt.slice() }; }
      g.step(1 / 30);
      for (const e of g.events) { if (e.type === 'distress') st[e.s.team].d++; if (e.type === 'ported') st[e.s.team].p++; if (e.type === 'done' && e.g.type === 'amph') mixn++; if (e.type === 'done' && e.g.type === 'light') light++; if (e.type === 'done' && e.g.type === 'shell') shell++; if (e.type === 'done' && e.g.type === 'spring') spring++; if (e.type === 'done' && e.g.team >= 0) st[e.g.team].own++; }
      g.events.length = 0; for (const s of g.snails) if (s.giving === 1) st[s.team].give += 0.6;
      if (n++ % 10 === 0) for (const s of g.snails) if (s.moving) { const f = s.face, [x, y, z] = W.F[f], up = W.c[f * 3 + 1] >= S.TOWN + 6 ? 1 : 0; tot++; hi += up; if (W.low[f]) low++; if (W.vox[W.id(x, y, z)] === 3) dk++; const h = hr[s.role] || (hr[s.role] = [0, 0]); h[0]++; h[1] += up; }
    }
    st.forEach((x, i) => { x.cov = g.total[i]; });
    const L = g.W.goals[0], win = g.ranking()[0], place = S.ALL.slice().sort((a, b) => g.score[b] - g.score[a]).indexOf(win); parentPort.postMessage({ r: { ...j, win, place, full: L.amt[win] >= g.need(L) - 0.5, ftime: g.t - fin.t, fgain: S.ALL.reduce((x, t) => x + L.amt[t] - fin.a[t], 0) / S.NT, s: g.score, st, mixn, light, shell, spring, low: low / tot * 100, swept: g.stats.swept || 0, bomb: g.stats.bomb || 0, stuck: g.stats.stuck, resc: g.stats.rescue, port: g.stats.port, high: hi / tot * 100, deck: dk / tot * 100, time: g.t, hr: Object.fromEntries(R.map(r => [r, hr[r] ? hr[r][1] / hr[r][0] * 100 : -1])) } });
  });
  parentPort.postMessage({});
}
