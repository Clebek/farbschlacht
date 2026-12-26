// Farbschlacht-Musik: Instrumente, Schlagzeug, Hall und Notenschrift. Alles wird berechnet, es gibt keine Aufnahmen.
const RATE = 44100, TAU = Math.PI * 2;
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, noise = () => rnd() * 2 - 1;
const hz = m => 440 * 2 ** ((m - 69) / 12), buf = s => new Float32Array(Math.ceil(s * RATE));

// ---------- Bausteine ----------
const env = (t, d, a, r) => t < a ? t / a : t > d ? Math.max(0, 1 - (t - d) / r) : 1; // d: Taste losgelassen, r: Ausklang
/** Obertöne aufaddieren. amps(k): Stärke des k-ten Tons, wob(t): Tonhöhe als Faktor, vol(t): Hüllkurve */
function add(len, f, amps, vol, wob = () => 1) {
  const o = buf(len), a = []; for (let k = 1; k < 40 && f * k < 11000; k++) { const v = amps(k); if (v) a.push([k, v]); }
  let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE; ph += f * wob(t) / RATE; let y = 0; for (const [k, v] of a) y += v * Math.sin(TAU * k * ph); o[i] = y * vol(t); } return o;
}
/** Tiefpass mit wanderndem Eckpunkt und Resonanz */
function sweep(x, cut, q = 0.7, mode = 'low') { let l = 0, b = 0; for (let i = 0; i < x.length; i++) { const g = 2 * Math.sin(Math.PI * Math.min(0.16, cut(i / RATE) / RATE)); l += g * b; const h = x[i] - l - b / q; b += g * h; x[i] = mode === 'low' ? l : mode === 'band' ? b : h; } return x; }
/** Gezupfte Saite (Karplus-Strong). bright: 0 bis 1, hold: Sekunden bis zum Verklingen */
function string(f, len, bright, hold, pick = 0.13) {
  const o = buf(len), n = RATE / f - 0.5, N = Math.floor(n), c = (1 - (n - N)) / (1 + (n - N)), d = new Float32Array(N), loss = 0.001 ** (1 / (f * hold)); let lp = 0;
  for (let i = 0; i < N; i++) { lp += bright * (noise() - lp); d[i] = lp; } const p = Math.max(1, Math.floor(N * pick)), e = d.slice(); for (let i = 0; i < N; i++) d[i] = e[i] - e[(i + N - p) % N];
  let j = 0, last = 0, ax = 0, ay = 0; for (let i = 0; i < o.length; i++) { const x = d[j]; o[i] = x; const m = (x + last) * 0.5 * loss; last = x; const y = c * m + ax - c * ay; ax = m; ay = y; d[j] = y; j = (j + 1) % N; } return o;
}
const fade = (o, d, r) => { const a = Math.floor(d * RATE), b = r * RATE; for (let i = a; i < o.length; i++) o[i] *= Math.max(0, 1 - (i - a) / b); return o; };
const mix = (...l) => { const o = new Float32Array(Math.max(...l.map(([x]) => x.length))); for (const [x, g] of l) for (let i = 0; i < x.length; i++) o[i] += x[i] * g; return o; };
const level = (o, v) => { let p = 0; for (const x of o) p = Math.max(p, Math.abs(x)); for (let i = 0; i < o.length; i++) o[i] *= v / (p || 1); return o; };

/** Gleich laut fürs Ohr statt gleich hoher Spitze: tiefe Töne zählen weniger, gemessen wird das lauteste Zehntel einer Sekunde */
const heard = o => { let l = 0, e = 0, top = 0; const w = RATE / 10, q = new Float32Array(o.length); for (let i = 0; i < o.length; i++) { l += 0.05 * (o[i] - l); q[i] = (o[i] - 0.7 * l) ** 2; e += q[i] - (i >= w ? q[i - w] : 0); top = Math.max(top, e); } return Math.sqrt(top / w); };
const loud = o => { const g = 0.25 / (heard(o) || 1); for (let i = 0; i < o.length; i++) o[i] *= g; return o; };

// ---------- Instrumente: (Tonhöhe in Hertz, Dauer in Sekunden) ----------
const INST = {
  tuba: (f, d) => add(d + 0.08, f, k => [1, 0.75, 0.5, 0.3, 0.17, 0.1, 0.05][k - 1] || 0, t => env(t, d, 0.018, 0.07) * (0.7 + 0.3 * Math.exp(-t * 9)), t => 1 - 0.035 * Math.exp(-t * 45)),
  horns: (f, d) => add(d + 0.06, f, k => Math.exp(-k * 0.32), t => env(t, d, 0.012, 0.05) * (0.6 + 0.4 * Math.exp(-t * 14)), t => 1 - 0.02 * Math.exp(-t * 50)),
  clarinet: (f, d) => add(d + 0.06, f, k => k % 2 ? 1 / k ** 1.15 * Math.exp(-k * 0.06) : 0.09 / k, t => env(t, d, 0.022, 0.05), t => (1 - 0.02 * Math.exp(-t * 40)) * (1 + 0.005 * Math.min(1, t * 3) * Math.sin(TAU * 5.4 * t))),
  accordion: (f, d) => { const v = t => env(t, d, 0.03, 0.07), a = k => Math.exp(-k * 0.2) / k ** 0.35; return mix([add(d + 0.08, f, a, v), 1], [add(d + 0.08, f * 1.0065, a, v), 0.8], [add(d + 0.08, f * 2.003, k => 1 / k ** 1.4, v), 0.35]); },
  kazoo: (f, d) => { const o = add(d + 0.06, f, k => 1 / k ** 0.55, t => env(t, d, 0.025, 0.05) * (0.85 + 0.15 * Math.sin(TAU * 31 * t)), t => (1 - 0.05 * Math.exp(-t * 28)) * (1 + 0.009 * Math.sin(TAU * 6 * t))); return mix([sweep(o.slice(), () => 1500, 2.2, 'band'), 1], [sweep(o, () => 900, 0.8), 0.45]); },
  whistle: (f, d) => { const o = add(d + 0.09, f, k => [1, 0.08, 0.03][k - 1] || 0, t => env(t, d, 0.045, 0.08), t => (1 - 0.045 * Math.exp(-t * 22)) * (1 + 0.007 * Math.min(1, t * 2.5) * Math.sin(TAU * 5.2 * t))), n = buf(d + 0.09); for (let i = 0; i < n.length; i++) n[i] = noise() * env(i / RATE, d, 0.03, 0.08); return mix([o, 1], [sweep(n, () => Math.min(6000, f * 1.02), 6, 'band'), 0.035]); },
  marimba: f => { const o = buf(0.9); for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] = Math.min(1, t * 900) * (Math.sin(TAU * f * t) * Math.exp(-t * 6.5) + 0.32 * Math.sin(TAU * f * 3.93 * t) * Math.exp(-t * 22) + 0.1 * Math.sin(TAU * f * 9.2 * t) * Math.exp(-t * 60)); } return fade(o, 0.8, 0.1); },
  pan: f => { const o = buf(1.2), p = [[1, 1, 4.2], [2, 0.62, 5.5], [2.006, 0.3, 5], [3.01, 0.26, 9], [4.12, 0.16, 13], [5.4, 0.06, 22]]; for (let i = 0; i < o.length; i++) { const t = i / RATE; let y = 0; for (const [k, a, r] of p) if (f * k < 12000) y += a * Math.sin(TAU * f * k * t + 0.6 * Math.exp(-t * 30)) * Math.exp(-t * r); o[i] = y * Math.min(1, t * 400); } return fade(o, 1.05, 0.15); },
  bells: f => { const o = buf(1.4); for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] = Math.min(1, t * 1500) * (Math.sin(TAU * f * t) * Math.exp(-t * 3.6) + 0.3 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 11) + 0.1 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 24)); } return fade(o, 1.2, 0.2); },
  vibes: (f, d) => { const l = Math.max(0.9, d + 0.6), o = buf(l); for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] = Math.min(1, t * 700) * (Math.sin(TAU * f * t) * Math.exp(-t * 1.8) + 0.16 * Math.sin(TAU * f * 4 * t) * Math.exp(-t * 7)) * (0.82 + 0.18 * Math.sin(TAU * 4.6 * t)); } return fade(o, l - 0.3, 0.3); },
  bouzouki: (f, d) => { const l = Math.max(d, 0.18) + 0.25; return fade(mix([string(f, l, 0.75, 1.5, 0.11), 1], [string(f * 1.0035, l, 0.75, 1.5, 0.12), 0.8], [string(f * 2.002, l, 0.8, 0.9, 0.1), 0.35]), l - 0.2, 0.2); },
  uke: (f, d) => { const l = d + 0.12; return fade(string(f, l, 0.42, 0.75, 0.3), d, 0.12); },
  guitar: (f, d) => { const l = d + 0.1; return fade(mix([string(f, l, 0.6, 1.2, 0.18), 1], [string(f * 2.003, l, 0.6, 0.8, 0.16), 0.25]), d, 0.1); },
  pizz: f => fade(string(f, 0.4, 0.3, 0.42, 0.38), 0.25, 0.15),
  bass: (f, d) => { const l = d + 0.07; return fade(mix([string(f, l, 0.22, 2.2, 0.25), 1], [add(l, f, k => [1, 0.25][k - 1] || 0, t => env(t, d, 0.006, 0.06) * Math.exp(-t * 1.6)), 0.7]), d, 0.06); },
  slap: (f, d) => { const l = d + 0.05; return fade(mix([string(f, l, 0.95, 1.6, 0.08), 0.9], [add(l, f, k => [1, 0.4, 0.15][k - 1] || 0, t => env(t, d, 0.004, 0.04) * Math.exp(-t * 2.5)), 0.7]), d, 0.05); },
  clav: (f, d) => { const l = Math.min(d, 0.22) + 0.05; return fade(sweep(add(l, f, k => Math.sin(k * 0.62) / k ** 0.6, t => Math.exp(-t * 7)), t => 500 + 3200 * Math.exp(-t * 16), 2.4), l - 0.05, 0.05); },
  square: (f, d) => add(d + 0.03, f, k => k % 2 ? 1 / k : 0, t => env(t, d, 0.004, 0.025) * (0.55 + 0.45 * Math.exp(-t * 7)), t => 1 + 0.006 * Math.min(1, Math.max(0, t - 0.15) * 5) * Math.sin(TAU * 6.5 * t)),
  pulse: (f, d) => add(d + 0.02, f, k => Math.sin(k * Math.PI * 0.25) / k, t => env(t, d, 0.003, 0.015) * Math.exp(-t * 5)),
  chipbass: (f, d) => add(d + 0.02, f, k => k % 2 ? (k % 4 === 1 ? 1 : -1) / k ** 1.7 : 0, t => env(t, d, 0.003, 0.015)),
};
const LOW = { tuba: 0.62, bass: 0.62, slap: 0.52, chipbass: 0.55 }; // Bässe treten hinter die Melodie zurück
// ---------- Schlagzeug und Quatschgeräusche ----------
const shot = (len, fn) => { const o = buf(len); for (let i = 0; i < o.length; i++) o[i] = fn(i / RATE); return fade(o, len * 0.8, len * 0.2); };
const hiss = (len, cut, q, mode, rate) => sweep(shot(len, t => noise() * Math.min(1, t * 2000) * Math.exp(-t * rate)), () => cut, q, mode);
const glide = (len, fn, vol) => { let p = 0; return shot(len, t => { p += fn(t) / RATE; return Math.sin(TAU * p) * vol(t); }); };
const DRUM = {
  kick: () => glide(0.28, t => 46 + 110 * Math.exp(-t * 38), t => Math.exp(-t * 13) * Math.min(1, t * 900)),
  thump: () => glide(0.2, t => 60 + 60 * Math.exp(-t * 40), t => Math.exp(-t * 18)),
  snare: () => mix([hiss(0.2, 1800, 0.7, 'high', 21), 0.7], [glide(0.14, t => 175 + 60 * Math.exp(-t * 50), t => Math.exp(-t * 26)), 0.7]),
  brush: () => hiss(0.14, 3000, 0.8, 'high', 24),
  hat: () => hiss(0.05, 6500, 0.8, 'high', 75), open: () => hiss(0.24, 6500, 0.8, 'high', 14),
  shaker: () => sweep(shot(0.09, t => noise() * Math.sin(Math.PI * Math.min(1, t / 0.08))), () => 5200, 1.2, 'band'),
  tamb: () => mix([hiss(0.18, 6000, 2.5, 'band', 20), 1], [glide(0.16, () => 5230, t => 0.12 * Math.exp(-t * 26)), 1]),
  clap: () => sweep(shot(0.18, t => noise() * (Math.exp(-t * 26) * 0.6 + [0, 0.011, 0.022].reduce((a, s) => a + (t >= s ? Math.exp(-(t - s) * 260) : 0), 0))), () => 1350, 1.3, 'band'),
  wood: () => glide(0.09, () => 860, t => Math.exp(-t * 55)), wood2: () => glide(0.09, () => 640, t => Math.exp(-t * 50)),
  conga: () => glide(0.22, t => 205 + 40 * Math.exp(-t * 60), t => Math.exp(-t * 17)), conga2: () => glide(0.26, t => 150 + 30 * Math.exp(-t * 60), t => Math.exp(-t * 14)),
  bell: () => mix([add(0.2, 562, k => k % 2 ? 1 / k : 0, t => Math.exp(-t * 20)), 1], [add(0.2, 845, k => k % 2 ? 1 / k : 0, t => Math.exp(-t * 20)), 0.8]),
  guiro: () => sweep(shot(0.2, t => noise() * (Math.sin(TAU * 62 * t) > 0.2 ? 1 : 0.05) * (0.4 + 3 * t)), () => 3400, 2, 'band'),
  noise8: () => { let v = 0, n = 0; return shot(0.11, t => { if (n++ % 6 === 0) v = noise() > 0 ? 1 : -1; return v * Math.exp(-t * 32); }); }, tick8: () => { let v = 0, n = 0; return shot(0.03, t => { if (n++ % 3 === 0) v = noise() > 0 ? 1 : -1; return v * Math.exp(-t * 110); }); },
  blubb: () => glide(0.16, t => 190 + 620 * (t / 0.16) ** 2, t => Math.sin(Math.PI * Math.min(1, t / 0.15))), // Schleimblase
  boing: () => { let p = 0; return shot(0.75, t => { p += (120 + 26 * Math.sin(TAU * 11 * t) * Math.exp(-t * 3)) / RATE; let y = 0; const c = 5 + 4 * Math.sin(TAU * 5.5 * t); for (let k = 1; k < 16; k++) y += Math.sin(TAU * k * p) * Math.exp(-((k - c) ** 2) / 5); return y * Math.exp(-t * 5); }); }, // Maultrommel
  slideUp: () => glide(0.55, t => 520 * 2 ** (t / 0.55 * 1.5) * (1 + 0.012 * Math.sin(TAU * 7 * t)), t => Math.min(1, t * 30) * (t > 0.45 ? Math.max(0, (0.55 - t) / 0.1) : 1)),
  slideDown: () => glide(0.7, t => 1500 * 2 ** (-t / 0.7 * 1.7) * (1 + 0.012 * Math.sin(TAU * 7 * t)), t => Math.min(1, t * 30) * (t > 0.6 ? Math.max(0, (0.7 - t) / 0.1) : 1)),
};

// ---------- Notenschrift: „e5:3“ ist E5 über drei Sechzehntel, „-:2“ eine Pause, „|“ prüft den Takt ----------
const STEP = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }, note = s => { const m = /^([a-g])(#|b)?(\d)$/.exec(s); if (!m) throw Error('Unbekannte Note ' + s); return STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };
const KINDS = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], m6: [0, 3, 7, 9] };
function read(text, chords) {
  const out = []; let at = 0; text.trim().split('|').map(b => b.trim()).filter(Boolean).forEach((bar, n) => { const from = at; for (const w of bar.split(/\s+/)) { const [a, l] = w.split(':'), len = +l; if (a !== '-') { if (chords) { const m = /^([A-G])(#|b)?(.*)$/.exec(a), k = m && KINDS[m[3]]; if (!k) throw Error('Unbekannter Akkord ' + a); out.push({ at, len, root: STEP[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), kind: k }); } else out.push({ at, len, m: note(a) }); } at += len; } if (at - from !== 16) throw Error(`Takt ${n + 1} hat ${at - from} statt 16 Sechzehntel: ${bar}`); }); return Object.assign(out, { len: at });
}
/** Akkordtöne in die Lage ab low legen */
const voice = (c, low) => c.kind.map(k => { let m = (c.root + k) % 12; while (m < low) m += 12; return m; }).sort((a, b) => a - b);
const bassNote = (c, low, k = 0) => { let m = (c.root + k) % 12; while (m < low) m += 12; return m; };

// ---------- Stück: Klänge auf eine Schleife legen; was über das Ende hinausklingt, beginnt vorn weiter ----------
class Song {
  /** steps: Länge in Sechzehnteln, bpm: Zahl oder Funktion (Sechzehntel → Tempo), swing: 0 bis 0.33 */
  constructor(steps, bpm, { swing = 0, room = 0.2 } = {}) {
    this.steps = steps; this.T = new Float64Array(steps + 1); for (let i = 0; i < steps; i++) this.T[i + 1] = this.T[i] + 15 / (typeof bpm === 'number' ? bpm : bpm(i)); this.swing = swing; this.room = room;
    this.n = Math.round(this.T[steps] * RATE); this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); this.SL = new Float32Array(this.n); this.SR = new Float32Array(this.n); this.cache = new Map();
  }
  time(s) { const w = ((s % this.steps) + this.steps) % this.steps, i = Math.floor(w); let t = this.T[i] + (w - i) * (this.T[i + 1] - this.T[i]); if (this.swing && i % 2 && w === i) t += this.swing * (this.T[i + 1] - this.T[i]); return t; }
  put(x, at, v, pan = 0, send = 1, ms = 3) { // ms: menschliche Ungenauigkeit
    let i = Math.round((this.time(at) + rnd() * ms / 1000) * RATE); v *= 0.92 + rnd() * 0.16; const l = v * Math.cos((pan + 1) * Math.PI / 4), r = v * Math.sin((pan + 1) * Math.PI / 4), s = send * this.room;
    for (let k = 0; k < x.length; k++, i++) { const j = i % this.n, y = x[k]; this.L[j] += y * l; this.R[j] += y * r; this.SL[j] += y * l * s; this.SR[j] += y * r * s; }
  }
  play(inst, m, at, len, v, pan, send, ms) { const i = Math.floor(at) % this.steps, d = Math.max(0.04, Math.round(len * (this.T[i + 1] - this.T[i]) * 100) / 100), k = `${inst} ${m} ${d}`; let x = this.cache.get(k); if (!x) this.cache.set(k, x = loud(INST[inst](hz(m), d))); this.put(x, at, v * (LOW[inst] || 1), pan, send, ms); }
  hit(d, at, v, pan = 0, send = 0.6) { const k = `${d} ${Math.floor(rnd() * 3)}`; let x = this.cache.get(k); if (!x) this.cache.set(k, x = level(DRUM[d](), 1)); this.put(x, at, v, pan, send, 2); }
  /** Melodie: gate kürzt die Töne, up verschiebt sie um Halbtöne */
  tune(inst, notes, at, v, { pan = 0, gate = 0.9, up = 0, send = 1 } = {}) { for (const n of notes) this.play(inst, n.m + up, at + n.at, n.len * gate, v * (n.at % 4 ? 0.92 : 1), pan, send); }
  /** Muster über steps Sechzehntel: „x“ laut, „o“ leise */
  beat(d, pat, at, len, v, pan) { const p = pat.replace(/\s/g, ''); for (let i = 0; i < len; i++) { const c = p[i % p.length]; if (c === 'x') this.hit(d, at + i, v, pan); else if (c === 'o') this.hit(d, at + i, v * 0.5, pan); } }
  finish() { // Hall (zweimal über die Schleife, damit er am Anfang schon da ist), Pegel, weiche Begrenzung
    const ch = [[this.L, this.SL, 0], [this.R, this.SR, 23]]; let e = 0; for (const [d, s, off] of ch) {
      const combs = [1557, 1617, 1491, 1422, 1277, 1356].map(k => ({ b: new Float32Array(k + off), i: 0, l: 0 })), alls = [556, 441, 341].map(k => ({ b: new Float32Array(k + off), i: 0 })); let hp = 0;
      for (let q = 0; q < 2; q++) for (let i = 0; i < this.n; i++) { let y = 0; for (const c of combs) { const o = c.b[c.i]; c.l += 0.62 * (o - c.l); c.b[c.i] = s[i] + c.l * 0.79; c.i = (c.i + 1) % c.b.length; y += o; } y *= 0.28; for (const a of alls) { const o = a.b[a.i], z = o - 0.5 * y; a.b[a.i] = y + 0.5 * z; a.i = (a.i + 1) % a.b.length; y = z; } if (q) d[i] += y; }
      for (let q = 0; q < 2; q++) { let l = hp; for (let i = 0; i < this.n; i++) { l += 0.0045 * (d[i] - l); if (q) d[i] -= l; } hp = l; } for (const x of d) e += x * x;
    }
    const g = 0.15 / Math.sqrt(e / 2 / this.n); let peak = 0; for (const [d] of ch) for (let i = 0; i < this.n; i++) { const x = d[i] * g, a = Math.abs(x); d[i] = a < 0.5 ? x : Math.sign(x) * (0.5 + 0.42 * Math.tanh((a - 0.5) / 0.42)); peak = Math.max(peak, Math.abs(d[i])); } this.peak = peak; return this;
  }
  wav() { const b = Buffer.alloc(44 + this.n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + this.n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(this.n * 4, 40); for (let i = 0; i < this.n; i++) { b.writeInt16LE(Math.round(this.L[i] * 32767), 44 + i * 4); b.writeInt16LE(Math.round(this.R[i] * 32767), 46 + i * 4); } return b; }
}
module.exports = { Song, read, voice, bassNote, INST, DRUM, hz, heard, RATE, reseed: s => { seed = s; } };
