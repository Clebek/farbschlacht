// Die sechs Stücke der Farbschlacht, eigens für das Spiel geschrieben. Ein Takt hat immer 16 Sechzehntel.
const { Song, read, voice, bassNote } = require('./klang.js'), B = 16;
const oom = (s, c, at, o = {}) => { for (const h of c) for (let i = 0; i < h.len; i += 8) { const p = at + h.at + i; s.play(o.low || 'tuba', bassNote(h, 33), p, 2.2, 0.62, -0.1, 0.5); s.play(o.low || 'tuba', bassNote(h, 31, h.kind[2]), p + 4, 2.2, 0.55, -0.1, 0.5); for (const d of [2, 6]) for (const m of voice(h, 55)) s.play(o.high || 'horns', m, p + d, 1.1, 0.13, 0.25, 0.8); } };
/** Zweite Stimme: der nächste Akkordton mindestens eine kleine Terz unter der Melodie */
const under = (n, c) => { const h = c.find(x => n.at >= x.at && n.at < x.at + x.len); for (let m = n.m - 3; ; m--) if (h.kind.some(k => (h.root + k - m) % 12 === 0)) return m; };

function polka() { // Schneckenpolka: Tuba, Hörner, Klarinette, dazu Pfeifen und Kazoo
  const s = new Song(48 * B, 112, { room: 0.16 });
  const A = read(`g5:2 e5:1 f5:1 g5:2 e5:2 c5:2 d#5:1 e5:3 -:2 | g5:2 e5:1 f5:1 g5:2 a5:2 g5:4 -:4 | f5:2 d5:1 e5:1 f5:2 d5:2 b4:2 c#5:1 d5:3 -:2 | f5:2 a5:1 g5:1 f5:2 d5:2 e5:4 -:4 |
    g5:2 e5:1 f5:1 g5:2 e5:2 c5:2 d#5:1 e5:3 -:2 | c6:2 a#5:1 a5:1 g5:2 e5:2 c5:4 -:4 | f5:2 a5:1 g5:1 f5:2 d#5:2 e5:2 g5:1 f5:1 e5:2 c5:2 | d5:2 e5:1 f5:1 g5:2 b4:2 c5:2 -:2 c5:2 -:2`), cA = read('C:16 | C:16 | G7:16 | G7:8 C:8 | C:16 | C7:16 | F:8 C:8 | G7:8 C:8', true);
  const Bm = read(`c5:4 a4:2 c5:2 f5:6 -:2 | e5:2 f5:2 g5:2 f5:2 d5:4 -:4 | c5:4 g4:2 a#4:2 e5:6 -:2 | d5:2 e5:2 f5:2 e5:2 c5:4 -:4 | c5:4 a4:2 c5:2 a5:6 -:2 | g5:2 a5:2 a#5:2 a5:2 f5:2 d5:2 -:4 | c5:2 d5:2 e5:2 g5:2 a#5:2 g5:2 e5:2 c5:2 | a5:2 c5:2 f5:4 g4:2 a4:2 b4:2 d5:2`), cB = read('F:16 | F:8 Bb:8 | C7:16 | C7:8 F:8 | F:16 | F7:8 Bb:8 | C7:16 | F:8 G7:8', true);
  const C = read(`a4:1 -:3 c5:1 -:3 e5:1 -:3 d#5:1 -:3 | e5:2 d#5:2 e5:2 c5:2 a4:4 -:4 | d5:1 -:3 f5:1 -:3 a5:1 -:3 g#5:1 -:3 | a5:2 g#5:2 b5:2 g#5:2 e5:4 -:4 | a4:1 -:3 c5:1 -:3 e5:1 -:3 d#5:1 -:3 | e5:2 d#5:2 e5:2 c5:2 a4:4 -:4 | f5:2 e5:2 d#5:2 e5:2 f5:2 e5:2 d5:2 b4:2 | a4:4 -:4 g4:2 a4:2 b4:2 d5:2`), cC = read('Am:16 | Am:16 | Dm:8 E7:8 | E7:16 | Am:16 | Am:16 | F:8 E7:8 | Am:8 G7:8', true);
  const drums = (at, bars, full) => { s.beat('kick', 'x...x...', at, bars * B, 0.42); s.beat(full ? 'snare' : 'brush', '..x...x...x...xo', at, bars * B, full ? 0.16 : 0.1, 0.1); s.beat('hat', '..o...o.', at, bars * B, 0.1, 0.3); s.beat('wood', '............x.x.', at + (bars - 1) * B, B, 0.3, -0.4); };
  [[0, 'clarinet', 0.34], [8, 'whistle', 0.3], [24, 'clarinet', 0.34], [40, 'kazoo', 0.3]].forEach(([b, i, v], n) => { oom(s, cA, b * B); s.tune(i, A, b * B, v, { gate: 0.78, pan: -0.15 }); if (n > 0) s.tune(n === 3 ? 'whistle' : 'pizz', A, b * B, n === 3 ? 0.17 : 0.2, { up: n === 3 ? 12 : -12, gate: 0.7, pan: 0.35 }); drums(b * B, 8, n > 0); });
  oom(s, cB, 16 * B); s.tune('accordion', Bm, 16 * B, 0.3, { gate: 0.92, pan: 0.1 }); drums(16 * B, 8, false); [1, 3, 5].forEach(b => { s.play('kazoo', 65, (16 + b) * B + 12, 1, 0.2, -0.4); s.play('kazoo', 72, (16 + b) * B + 14, 1.4, 0.2, -0.4); });
  for (const h of cC) for (let i = 0; i < h.len; i += 8) { s.play('pizz', bassNote(h, 40), 32 * B + h.at + i, 2, 0.6, -0.2); s.play('pizz', bassNote(h, 40, h.kind[2]), 32 * B + h.at + i + 4, 2, 0.5, -0.2); } // Schleichen auf Zehenspitzen
  s.tune('pizz', C, 32 * B, 0.55, { pan: 0.15 }); s.tune('clarinet', C, 32 * B, 0.25, { up: -12, gate: 0.6, pan: 0.3 }); s.beat('wood2', 'x...o...', 32 * B, 8 * B, 0.17, 0.4); [1, 5].forEach(b => s.hit('blubb', (32 + b) * B + 13, 0.3, 0.3)); s.hit('boing', 35 * B + 10, 0.24, -0.2); s.hit('slideUp', 39 * B + 9, 0.13, 0.2); s.hit('slideDown', 23 * B + 11, 0.1, -0.2); return s;
}

function sirtaki() { // Sirtaki im Schneckentempo: fängt gemütlich an und wird immer schneller
  const total = 48 * B, s = new Song(total, i => { const p = i / total; return p > 0.985 ? 100 : 70 + 86 * Math.min(1, p / 0.86) ** 1.25; }, { room: 0.2 });
  const A = read(`a4:4 a#4:2 a4:2 g4:2 f#4:2 d#4:4 | f#4:3 g4:1 f#4:2 d#4:2 d4:8 | g4:4 a#4:2 a4:2 g4:2 a4:2 a#4:4 | a4:3 a#4:1 a4:2 g4:2 f#4:8 | a4:4 a#4:2 a4:2 d5:4 c5:2 a#4:2 | a4:2 a#4:2 a4:2 g4:2 g4:8 | c5:3 a#4:1 a4:2 g4:2 f#4:2 g4:2 a4:2 g4:2 | f#4:3 g4:1 d#4:2 f#4:2 d4:8`), cA = read('D:16 | D:16 | Gm:16 | D:16 | D:16 | Gm:16 | Cm:8 D:8 | D:16', true);
  const M = read(`d5:2 d5:1 c5:1 a#4:2 d5:2 c5:2 a#4:2 g4:4 | c5:2 c5:1 a#4:1 a4:2 c5:2 a#4:2 a4:2 f4:4 | a#4:2 a#4:1 a4:1 g4:2 a#4:2 a4:2 g4:2 d#4:4 | f#4:2 g4:2 a4:2 a#4:2 a4:4 d4:4 | d5:1 d5:1 d5:2 c5:2 a#4:2 g5:4 f5:2 d5:2 | c5:1 c5:1 c5:2 a#4:2 a4:2 f5:4 d#5:2 c5:2 | a#4:2 g4:2 a#4:2 d#5:2 d5:2 c5:2 a#4:2 a4:2 | f#4:2 a4:2 c5:2 a4:2 d5:4 -:4`), cM = read('Gm:16 | F:16 | Eb:16 | D:16 | Gm:16 | F:16 | Eb:8 D:8 | D:16', true);
  const band = (c, at, busy) => { for (const h of c) for (let i = 0; i < h.len; i += 8) { const p = at + h.at + i; s.play('bass', bassNote(h, 31), p, 3.4, 0.62, -0.1, 0.4); s.play('bass', bassNote(h, 31, h.kind[2]), p + 4, 3, 0.5, -0.1, 0.4); for (const d of busy ? [2, 6] : [4]) voice(h, 55).forEach((m, k) => s.play('guitar', m, p + d + k * 0.06, 1.6, 0.17, 0.3)); } };
  [[0, A, cA], [8, M, cM], [16, A, cA], [24, M, cM], [32, A, cA], [40, M, cM]].forEach(([b, m, c], n) => {
    const at = b * B; band(c, at, n > 0); s.tune('bouzouki', m, at, 0.48, { pan: -0.2, gate: 1 }); if (n > 1) for (const x of m) s.play('bouzouki', under(x, c), at + x.at, x.len, 0.26, -0.4); if (n === 3 || n === 5) s.tune('accordion', m, at, 0.15, { pan: 0.3, up: 0 }); if (n === 4) s.tune('clarinet', m, at, 0.2, { pan: 0.35, up: 12 });
    s.beat('tamb', n < 2 ? '....x...' : '..x...x.', at, 8 * B, 0.1, 0.35); if (n > 0) s.beat('kick', 'x.......', at, 8 * B, 0.4); if (n > 1) s.beat('clap', '....x...', at, 8 * B, 0.14 + n * 0.02, 0); if (n > 3) s.beat('kick', '....x...', at, 8 * B, 0.3); });
  s.hit('blubb', 7 * B + 12, 0.25, 0.4); s.hit('blubb', 7 * B + 14, 0.3, 0.4); s.hit('slideDown', 47 * B + 9, 0.12, 0.1); s.hit('clap', 47 * B + 8, 0.4); return s;
}

function funk() { // Schleimspur-Funk: Slap-Bass, Clavinet und ein sehr ernst gemeintes Kazoo
  const s = new Song(40 * B, 104, { swing: 0.16, room: 0.12 }), E = read('e2:3 e3:1 -:2 d3:1 e3:1 g2:2 a2:2 a#2:1 b2:1 d3:2'), A7 = read('a2:3 a3:1 -:2 g3:1 a3:1 c3:2 c#3:2 e3:2 g2:1 d#2:1'), C7 = read('c3:3 c4:1 -:2 a#3:1 c4:1 g2:2 a2:2 a#2:2 b2:2'), H7 = read('b2:3 b3:1 -:2 a3:1 b3:1 f#2:2 a2:2 b2:2 d#2:2');
  const cA = read('Em7:16 | Em7:16 | A7:16 | A7:16 | Em7:16 | Em7:16 | A7:16 | A7:16', true), cB = read('C7:16 | B7:16 | Em7:16 | Em7:16 | C7:16 | B7:16 | Em7:16 | B7:16', true), bA = [E, E, A7, A7, E, E, A7, A7], bB = [C7, H7, E, E, C7, H7, E, H7];
  const T = read(`-:2 b4:1 d5:1 e5:2 d5:1 b4:1 a4:1 a#4:1 b4:2 -:4 | -:2 e5:1 g5:1 a5:1 a#5:1 a5:1 g5:1 e5:2 d5:2 e5:2 -:2 | -:2 c#5:1 e5:1 g5:2 e5:1 c#5:1 a4:2 g4:1 a4:1 -:4 | b4:1 -:1 b4:1 -:1 a4:1 g4:1 e4:4 -:6 | -:2 b4:1 d5:1 e5:2 d5:1 b4:1 a4:1 a#4:1 b4:2 -:4 | -:2 e5:1 g5:1 a5:1 a#5:1 a5:1 g5:1 b5:2 a5:2 g5:2 -:2 | -:2 c#5:1 e5:1 g5:2 a5:1 g5:1 e5:2 c#5:1 a4:1 -:4 | b4:1 -:1 d5:1 -:1 b4:1 a4:1 e4:4 -:6`);
  const U = read(`c5:4 e5:4 g5:4 a#5:4 | a5:2 f#5:2 d#5:2 b4:2 c5:2 d#5:2 f#5:4 | g5:3 e5:1 -:2 g5:2 e5:4 -:4 | d5:1 e5:1 d5:1 b4:1 a4:2 g4:2 e4:4 -:4 | c5:4 e5:4 g5:4 a#5:4 | a5:2 b5:2 a5:2 f#5:2 d#5:2 f#5:2 b4:4 | e5:6 d5:2 b4:4 -:4 | b4:2 c#5:2 d#5:2 f#5:2 a5:4 -:4`);
  const groove = (at, bass, ch, full) => {
    bass.forEach((b, i) => s.tune('slap', b, at + i * B, 0.62, { gate: 0.75, pan: 0, send: 0.2 })); if (ch) for (const h of ch) [...'..x..x.x..x..x..'].forEach((c, i) => { if (c === 'x') voice(h, 57).forEach(m => s.play('clav', m, at + h.at + i, 1.2, 0.13, 0.35)); });
    s.beat('kick', 'x.....x...x.....', at, 8 * B, 0.5); s.beat('snare', full ? '....x..o.o..x..o' : '....x.......x...', at, 8 * B, 0.27, 0.05); s.beat('hat', 'x.o.x.o.x.o.x.oo', at, 8 * B, 0.1, -0.3); if (full) s.beat('open', '..............x.', at, 8 * B, 0.08, -0.3);
  };
  const stab = (at, c) => { for (const h of c) for (const [i, l] of [[0, 1], [3, 1.6], [10, 1]]) voice(h, 60).forEach(m => s.play('horns', m, at + h.at + i, l, 0.13, -0.35)); };
  groove(0, bA, null, false); groove(8 * B, bA, cA, true); groove(16 * B, bB, cB, true); groove(24 * B, bA, cA, true); groove(32 * B, bB, cB, true);
  s.tune('kazoo', T, 0, 0.36, { gate: 0.85, pan: 0.1 }); s.tune('kazoo', T, 8 * B, 0.34, { gate: 0.85, pan: 0.1 }); s.tune('clarinet', T, 8 * B, 0.2, { gate: 0.8, pan: -0.3, up: 12 }); s.tune('accordion', U, 16 * B, 0.27, { pan: 0.05 }); stab(16 * B, cB); s.tune('whistle', T, 24 * B, 0.28, { gate: 0.85, up: 12 }); s.tune('kazoo', U, 32 * B, 0.33, { pan: 0.1 }); s.tune('horns', U, 32 * B, 0.2, { pan: -0.25, up: -12 }); stab(32 * B, cB);
  [3, 7, 11, 27, 31].forEach((b, i) => { s.hit(i % 2 ? 'boing' : 'blubb', b * B + 11, 0.26, 0.35); if (!(i % 2)) s.hit('blubb', b * B + 13, 0.3, 0.35); }); s.hit('slideUp', 15 * B + 9, 0.13, -0.2); s.hit('slideDown', 39 * B + 9, 0.11, 0.2); return s;
}

function calypso() { // Muschel-Calypso: Steeldrum am Strand
  const s = new Song(40 * B, 106, { room: 0.18 });
  const A = read(`e5:3 g5:3 c6:2 a5:3 g5:3 e5:2 | f5:3 a5:3 c6:2 a5:6 -:2 | d5:3 g5:3 b5:2 a5:3 f5:3 d5:2 | e5:3 d5:3 c5:2 g5:6 -:2 | e5:3 g5:3 c6:2 d6:3 c6:3 g5:2 | a5:3 c6:3 f5:2 a5:6 g5:2 | f5:2 e5:2 d5:2 b4:2 d5:3 f5:3 b5:2 | c6:3 g5:3 e5:2 c5:4 -:4`), cA = read('C:16 | F:16 | G7:16 | C:16 | C:16 | F:16 | G7:16 | C:16', true);
  const M = read(`a5:2 -:1 a5:1 c6:2 a5:2 e5:4 -:4 | g5:2 -:1 g5:1 b5:2 g5:2 e5:4 -:4 | f5:2 -:1 f5:1 a5:2 f5:2 c5:2 d5:2 f5:4 | e5:6 d5:2 c5:4 -:4 | a5:2 -:1 a5:1 c6:2 a5:2 e6:4 d6:2 c6:2 | b5:2 -:1 b5:1 g5:2 b5:2 e5:4 -:4 | a5:2 c6:2 a5:2 f5:2 b5:2 d6:2 b5:2 g5:2 | f5:2 d5:2 b4:2 d5:2 g5:4 -:4`), cM = read('Am:16 | Em:16 | F:16 | C:16 | Am:16 | Em:16 | F:8 G:8 | G7:16', true);
  const band = (c, at, more) => {
    for (const h of c) for (let i = 0; i < h.len; i += 8) { const p = at + h.at + i; s.play('bass', bassNote(h, 33), p, 2.8, 0.62, 0, 0.3); s.play('bass', bassNote(h, 33, h.kind[2]), p + 3, 2.6, 0.5, 0, 0.3); s.play('bass', bassNote(h, 33, h.kind[1]), p + 6, 1.8, 0.5, 0, 0.3); for (const d of [2, 5, 7]) voice(h, 60).forEach((m, k) => s.play('uke', m, p + d + k * 0.05, 1.1, 0.16, 0.35)); if (more) { const v = voice(h, 60); [0, 1, 2, 1, 0, 2, 1, 2].forEach((k, j) => s.play('marimba', v[k], p + j, 1, 0.13, -0.4)); } }
    s.beat('kick', 'x.......x.......', at, 8 * B, 0.4); s.beat('shaker', 'xoxoxoxoxoxoxoxo', at, 8 * B, 0.13, 0.4); s.beat('conga', '......x.......xx', at, 8 * B, 0.28, -0.3); s.beat('conga2', '...x.......x....', at, 8 * B, 0.26, -0.3); s.beat('wood', 'x..x..x...x.x...', at, 8 * B, 0.1, 0.25);
  };
  [[0, A, cA, 'pan', 0], [8, A, cA, 'pan', 1], [16, M, cM, 'marimba', 0], [24, A, cA, 'whistle', 1], [32, M, cM, 'pan', 1]].forEach(([b, m, c, i, more]) => { band(c, b * B, more); s.tune(i, m, b * B, i === 'whistle' ? 0.28 : 0.44, { pan: -0.1 }); if (more && i === 'pan') for (const n of m) s.play('pan', under(n, c), b * B + n.at, n.len, 0.2, 0.3); });
  s.tune('marimba', M, 16 * B, 0.22, { up: -12, pan: 0.3 }); s.beat('guiro', '....x.......x...', 32 * B, 8 * B, 0.12, 0.3); [3, 19, 27].forEach(b => { s.hit('blubb', b * B + 14, 0.28, 0.3); }); s.hit('slideUp', 31 * B + 9, 0.12, 0.2); s.hit('boing', 39 * B + 10, 0.2, -0.3); return s;
}

function turbo() { // Turbo-Schnecke: Verfolgungsjagd wie aus einem alten Videospiel
  const s = new Song(48 * B, 158, { room: 0.07 });
  const A = read(`a4:2 c5:2 e5:2 a5:4 g5:2 e5:4 | f5:4 e5:2 c5:2 a4:4 c5:4 | b4:2 d5:2 g5:2 b5:4 a5:2 g5:4 | g#5:4 b5:2 g#5:2 e5:8 | a5:2 e5:2 c5:2 a5:4 b5:2 c6:4 | c6:4 a5:2 f5:2 c5:4 f5:4 | g5:2 d5:2 b4:2 d5:2 e5:2 g#5:2 b5:2 e6:2 | a5:4 e5:4 a5:4 -:4`), cA = read('Am:16 | F:16 | G:16 | E:16 | Am:16 | F:16 | G:8 E:8 | Am:16', true);
  const M = read(`c6:2 -:2 g5:2 -:2 e5:2 g5:2 c6:4 | b5:2 -:2 g5:2 -:2 d5:2 g5:2 b5:4 | a5:2 b5:2 c6:2 b5:2 a5:2 g5:2 e5:4 | g5:6 e5:2 b4:8 | a5:2 -:2 f5:2 -:2 c5:2 f5:2 a5:4 | g5:2 -:2 e5:2 -:2 c5:2 e5:2 g5:4 | f5:2 e5:2 d5:2 e5:2 f5:2 g5:2 a5:4 | g#5:2 a5:2 b5:2 g#5:2 e5:4 -:4`), cM = read('C:16 | G:16 | Am:16 | Em:16 | F:16 | C:16 | Dm:16 | E:16', true);
  [[0, A, cA], [8, A, cA], [16, M, cM], [24, A, cA], [32, M, cM], [40, A, cA]].forEach(([b, m, c], n) => {
    const at = b * B; for (const h of c) { for (let i = 0; i < h.len; i += 2) s.play('chipbass', bassNote(h, 36) + (i % 4 ? 12 : 0), at + h.at + i, 1.6, 0.4, 0, 0.2, 0); const v = voice(h, 64); v.push(v[0] + 12); if (n) for (let i = 0; i < h.len; i++) s.play('pulse', v[[0, 1, 2, 3, 2, 1][i % 6]], at + h.at + i, 0.9, 0.12, i % 2 ? 0.5 : -0.5, 1, 0); }
    s.tune('square', m, at, n === 3 ? 0.18 : 0.27, { gate: 0.85, pan: -0.05 }); if (n === 3) s.tune('clarinet', m, at, 0.24, { up: -12, pan: 0.2 }); if (n === 1 || n === 5) for (const x of m) if (x.at % 16 < 13) s.play('pulse', x.m, at + x.at + 2, x.len, 0.13, 0.5, 1, 0); if (n === 4) s.tune('bells', m, at, 0.2, { up: 12, pan: 0.3 });
    s.beat('kick', 'x...x...', at, 8 * B, 0.36); s.beat('noise8', n ? '....x.......x.x.' : '....x.......x...', at, 8 * B, 0.13); s.beat('tick8', 'o.x.o.x.', at, 8 * B, 0.09, 0.2); });
  s.beat('noise8', 'xxxxxxxx', 23 * B + 8, 8, 0.16); s.beat('noise8', 'x.x.xxxx', 47 * B + 8, 8, 0.18); [7, 31].forEach(b => { s.hit('blubb', b * B + 12, 0.32); s.hit('blubb', b * B + 14, 0.36); }); s.hit('slideUp', 15 * B + 12, 0.14); s.hit('slideDown', 39 * B + 8, 0.14); return s;
}

function siesta() { // Siesta am Hafen: Ukulele, Pfeifen und ein müder Bass
  const s = new Song(32 * B, 90, { swing: 0.1, room: 0.26 });
  const A = read(`e5:6 g5:2 b5:6 a5:2 | g5:4 e5:2 c#5:2 a4:8 | f5:6 a5:2 c6:6 b5:2 | a5:3 g5:3 f5:2 d5:8 | e5:6 g5:2 b5:4 d6:4 | c6:6 a#5:2 g5:8 | a5:4 c6:4 g#5:4 f5:4 | e5:4 d5:4 b4:4 -:4`), cA = read('Cmaj7:16 | A7:16 | Dm7:16 | G7:16 | Cmaj7:16 | C7:16 | Fmaj7:8 Fm6:8 | C:8 G7:8', true);
  const M = read(`a5:2 g5:2 a5:2 c6:6 -:4 | g5:2 f#5:2 g5:2 b5:6 -:4 | f5:2 e5:2 f5:2 a5:2 g5:2 f5:2 d5:4 | e5:8 -:8 | a5:2 g5:2 a5:2 c6:6 e6:4 | d6:4 b5:4 c#6:4 a5:4 | f#5:2 a5:2 c6:4 b5:2 a5:2 f#5:4 | g5:6 f5:2 d5:4 -:4`), cM = read('Fmaj7:16 | Em7:16 | Dm7:8 G7:8 | Cmaj7:16 | Fmaj7:16 | Em7:8 A7:8 | D7:16 | G7:16', true);
  const band = (c, at, n) => {
    for (const h of c) for (let i = 0; i < h.len; i += 8) { const p = at + h.at + i; s.play('bass', bassNote(h, 33), p, 5, 0.6, 0, 0.3); s.play('bass', bassNote(h, 31, h.kind[2]), p + 6, 1.8, 0.45, 0, 0.3); for (const d of (h.at + i) % 16 ? [2, 5] : [0, 3, 6]) voice(h, 58).forEach((m, k) => s.play('uke', m, p + d + k * 0.09, 1.7, 0.18, 0.3)); }
    s.beat('shaker', 'xoooxoooxoooxooo', at, 8 * B, 0.09, 0.4); s.beat('thump', 'x.....o.x.....o.', at, 8 * B, 0.3); s.beat('wood2', 'x..x..x...x..x..', at, 8 * B, 0.09, -0.35); if (n) s.beat('brush', '....x.......x...', at, 8 * B, 0.09);
  };
  band(cA, 0, 0); band(cA, 8 * B, 1); band(cM, 16 * B, 1); band(cA, 24 * B, 1); s.tune('whistle', A, 0, 0.32, { gate: 0.94 }); s.tune('vibes', A, 8 * B, 0.36, { pan: -0.2 }); s.tune('clarinet', M, 16 * B, 0.26, { up: -12, pan: 0.1 }); s.tune('vibes', M, 16 * B, 0.17, { pan: -0.3 }); s.tune('whistle', A, 24 * B, 0.3, { gate: 0.94 }); s.tune('accordion', A, 24 * B, 0.12, { up: -12, pan: -0.3 });
  [3, 11, 27].forEach(b => { s.hit('blubb', b * B + 12, 0.2, 0.4); s.hit('blubb', b * B + 15, 0.16, 0.4); }); s.hit('slideDown', 19 * B + 9, 0.07, 0.2); s.hit('boing', 31 * B + 12, 0.13, -0.3); return s;
}

module.exports = { polka, sirtaki, funk, calypso, turbo, siesta };
