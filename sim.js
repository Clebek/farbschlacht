// Farbschlacht: Spielregeln ohne Grafik. Läuft im Browser und in Node (für Testspiele).
(function (root) {
'use strict';
const Karten = root.Karten || require('./karten.js');

// ---------- Stellschrauben ----------
const RULES = {
  teamSize: 3,          // Schnecken je Team
  tank: 40,             // Grundgröße Farbspeicher
  over: [0, 3, 6, 9],   // Kosten zum Übermalen fremder Farbe je Stärke 1..3 (pro Feldlänge)
  speed: 5,             // Felder pro Sekunde
  enemySpeed: 1,        // Tempo der gegnerischen Teams
  time: 1,              // Faktor für die Dauer der Events
  need: 1,              // Faktor für die Farbmenge der Ziele
  map: 'insel',         // Karte, siehe karten.js
};
const TEAMS = [
  { name: 'Rot', key: 'rot' }, { name: 'Gelb', key: 'gelb' }, { name: 'Grün', key: 'gruen' }, { name: 'Blau', key: 'blau' }, // Nachbarn auf der Insel in dieser Reihenfolge
];
const NT = TEAMS.length, ALL = TEAMS.map((_, i) => i);
const MIX = { '01': 'Orange', '12': 'Limette', '23': 'Türkis', '30': 'Violett' };
// Finale: Punkte füllen den Leuchtturm vor. Mehr Punkte bringen immer mehr Vorsprung, jeder weitere aber etwas weniger.
// Voll ist er, wenn das führende Team noch REST Farbe dazugibt; wer weniger Punkte hat, braucht entsprechend mehr.
const REST = 180, head = v => 5 * Math.max(0, v) ** 0.7;
const WARN = 20; // so viele Sekunden vor Hitze und Regen wird gewarnt
const BOMB = { n: 3, need: 24, r: 4.5, every: 12 }; // Farbbomben: höchstens so viele zugleich, Farbbedarf, Umkreis, Sekunden bis zur nächsten
const ROLES = {
  // wid: Breite der Spur, lev: Stärke der Spur ohne Umschalttaste
  tank:   { name: 'Tankschnecke', cap: 2.4, speed: 0.7, size: 1.22, wid: 1.35, lev: 2, info: 'Riesiger Speicher und breite, starke Spur, aber langsam' },
  scout:  { name: 'Späherin', cap: 0.9, speed: 1.4, size: 0.86, wid: 0.5, lev: 1, info: 'Schnell und weit unterwegs: dünne Spur, halber Verbrauch, sieht Gegner' },
  mason:  { name: 'Verstärkerin', cap: 1.38, speed: 1, size: 1.0, wid: 1, lev: 1, info: 'Verstärkt Wege doppelt so schnell' },
  all:    { name: 'Allrounderin', cap: 1.3, speed: 1.05, size: 1.0, wid: 1, lev: 1, info: 'Von allem etwas' },
};
const NAMES = [['Rubina', 'Kirsa', 'Mohna', 'Paprika'], ['Zitra', 'Sola', 'Honia', 'Currya'], ['Minza', 'Olivia', 'Farna', 'Smaragda'], ['Azura', 'Marina', 'Indiga', 'Kobalta']];

// Farbe liegt in einem feinen Raster: je Würfelseite SxS Messpunkte, Randpunkte teilen sich Nachbarn
const S = 9, SS = S * S, BR = 0.42, INKCOST = 1.19, ROUND = 0.3;
const WGT = Float32Array.from({ length: SS }, (_, i) => { const a = i % S, b = i / S | 0; return (a % (S - 1) ? 1 : 0.5) * (b % (S - 1) ? 1 : 0.5) / (S - 1) ** 2; });
const EDGE = [0, 1, 2, 3].map(k => Array.from({ length: S }, (_, i) => k === 0 ? i * S + S - 1 : k === 1 ? i * S : k === 2 ? (S - 1) * S + i : i));
const h3 = (x, y, z) => { const q = Math.sin(x * 41.3 + y * 73.7 + z * 289.1) * 4375.5; return q - Math.floor(q); };
function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = v => v * v * (3 - 2 * v), a = f(x - X), b = f(y - Y), c = f(z - Z), m = (p, q, t) => p + (q - p) * t;
  return m(m(m(h3(X, Y, Z), h3(X + 1, Y, Z), a), m(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), a), b), m(m(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), a), m(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), a), b), c);
}

// ---------- Welt aus Würfeln ----------
// Die Insel sieht aus Sicht jedes Teams gleich aus: ein Viertel wird gebaut und dreimal um die Mitte gedreht
const N = 75, H = 26, MID = 37, LAND = 33, K = LAND / 24; // K: Größe gegenüber der ersten Karte
const LANE = 3; // so breit ist jede Gasse mindestens
const TOWN = 6, SHORE = 36.5; // Stadtboden liegt über Grotten und Strand, der Strand reicht bis SHORE
const DECK = TOWN + 8; // Höhe der Brücken zum Hügel
const EBB = 0.52, FLOOD = 5.2; // Wasserstand bei Ebbe und Flut
const DIRS = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const TANG = [[2,3,4,5],[2,3,4,5],[0,1,4,5],[0,1,4,5],[0,1,2,3],[0,1,2,3]];

function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const turn = (k, x, z) => { for (; k > 0; k--) [x, z] = [-z, x]; return [x, z]; }; // Vierteldrehung um die Mitte

// Die Inselstadt, alle anderen Karten stehen in karten.js
function buildIsland(rand) {
  const vox = new Uint8Array(N * N * H), rel = new Int8Array(N * N * H).fill(-1);
  const id = (x, y, z) => x + N * (z + N * y);
  const solid = (x, y, z) => x >= 0 && z >= 0 && y >= 0 && x < N && z < N && y < H && vox[id(x, y, z)] > 0;
  const hgt = new Int8Array(N * N), used = new Uint8Array(N * N), at2 = (x, z) => x + MID + (z + MID) * N; // x, z ab hier von der Mitte aus gezählt
  // Hügel aus drei hohen Terrassen
  for (let z = -MID; z <= MID; z++) for (let x = -MID; x <= MID; x++) { const r = Math.hypot(x, z), a = Math.atan2(z, x); const w = 0.7 * Math.sin(a * 8); hgt[at2(x, z)] = r < 6.5 ? TOWN + 12 : r < 12 ? TOWN + 8 : r < 17 ? TOWN + 4 : r < LAND + w ? TOWN : r < SHORE - 0.3 + w * 0.4 ? 1 : 0; }
  const quad = (x0, z0, w, d, fn) => { for (let k = 0; k < 4; k++) { const [a, b] = turn(k, x0, z0), [e, f] = turn(k, x0 + w - 1, z0 + d - 1); fn(Math.min(a, e), Math.min(b, f), Math.abs(a - e) + 1, Math.abs(b - f) + 1, k); } };
  const each = (x0, z0, w, d, fn) => { for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) fn(x, z, at2(x, z)); };
  const flat = (cx, cz, m, h) => quad(cx - m, cz - m, 2 * m + 1, 2 * m + 1, (x, z, w, d) => each(x, z, w, d, (i, j, c) => { if (hgt[c] && !used[c]) hgt[c] = h; }));
  const reserve = (cx, cz, m) => quad(cx - m, cz - m, 2 * m + 1, 2 * m + 1, (x, z, w, d) => each(x, z, w, d, (i, j, c) => { used[c] = 1; }));
  const goals = [], bases = [], boxes = [];
  const addGoal = (type, x, y, z, extra) => goals.push(Object.assign({ id: goals.length, type, x: x + MID, y, z: z + MID, amt: ALL.map(() => 0), owner: -1, done: false, stage: 0 }, extra));
  const pillar = (x0, z0, w, d, top, kind) => { // Block vom Boden bis zur Höhe top
    each(x0, z0, w, d, (x, z, c) => { for (let y = hgt[c]; y < top; y++) { const i = id(x + MID, y, z + MID); if (!vox[i]) { vox[i] = 2; rel[i] = y - hgt[c]; } } used[c] = 1; });
    boxes.push({ x0, z0, x1: x0 + w, z1: z0 + d, top, kind });
  };
  const span = (x0, z0, w, d, y) => each(x0, z0, w, d, (x, z) => { const i = id(x + MID, y - 1, z + MID); if (!vox[i]) vox[i] = 3; }); // Brücke, oben begehbar auf Höhe y
  const hole = (x0, z0, w, d, y, h) => each(x0, z0, w, d, (x, z) => { for (let q = y; q < y + h; q++) vox[id(x + MID, q, z + MID)] = 0; });
  // Feste Plätze eines Viertels: Basis, Amphore, drei Kuppeln, Türme
  flat(27, 0, 4, TOWN); reserve(27, 0, 2); reserve(11, 11, 2); flat(11, 11, 2, TOWN + 4); flat(0, 0, 3, TOWN + 12); reserve(0, 0, 2);
  flat(24, 10, 4, TOWN); flat(24, -10, 4, TOWN); flat(15, 0, 5, TOWN + 4); flat(18, 8, 2, TOWN); flat(18, -8, 2, TOWN); flat(18, 18, 4, TOWN); reserve(13, 18, 2); // Schacht
  for (let k = 0; k < 4; k++) { const [x, z] = turn(k, 27, 0); bases.push({ team: k, x: x + MID, y: TOWN, z: z + MID }); }
  // Schmale Gräben im Gelände auffüllen, damit es nicht runter und sofort wieder hoch geht
  const wall = (x, z, dx, dz, h, m) => { for (let k = 1; k <= m; k++) { const X = x + dx * k, Z = z + dz * k; if (Math.abs(X) <= MID && Math.abs(Z) <= MID && hgt[at2(X, Z)] > h) return k; } return 99; };
  const tight = (x, z) => { const h = hgt[at2(x, z)]; return h > 0 && [[1, 0], [0, 1]].some(([a, b]) => wall(x, z, a, b, h, LANE) + wall(x, z, -a, -b, h, LANE) - 1 < LANE); };
  for (let n = 0; n < 16; n++) { const up = []; each(-MID, -MID, N, N, (x, z, c) => { if (!used[c] && tight(x, z)) up.push(c); }); if (!up.length) break; for (const c of up) hgt[c]++; }
  // ---------- Ziele ----------
  addGoal('light', 0, TOWN + 12, 0, { name: 'Leuchtturm' });
  // Amphoren stehen von beiden Partnerteams aus auf der anderen Seite des Hügels, die Wege der Paare kreuzen sich
  for (let k = 0; k < 4; k++) { const [x, z] = turn(k + 2, 11, 11), q = (k + 1) % 4; addGoal('amph', x, TOWN + 4, z, { name: 'Amphore ' + MIX['' + k + q], pair: [k, q] }); }
  for (let k = 0; k < 4; k++) { const [x, z] = turn(k, 27, 27); addGoal('boat', x, 0, z, { name: 'Boot', ang: Math.atan2(z, x) }); }
  // Jedes Team hat drei eigene Kuppeln, alle bei den anderen: neben beiden Nachbarn und am Hang vor dem Team gegenüber
  for (let t = 0; t < 4; t++) for (const [b, x, z, name] of [[t + 3, 26, 10, 'Kuppel'], [t + 1, 26, -10, 'Kuppel'], [t + 2, 15, 0, 'Große Kuppel']]) { const [X, Z] = turn(b % 4, x, z); pillar(X - 2, Z - 2, 5, 5, DECK, 'goal'); addGoal('dome', X, DECK, Z, { name, perm: true, team: t, far: b === t + 2 }); }
  // Ecktürme mit Windmühle für alle; Brücken führen über die Wachtürme auf den Hügel
  quad(16, 16, 5, 5, (x, z, w, d, k) => { pillar(x, z, w, d, TOWN + 12, 'tower'); addGoal('mill', x + 2, TOWN + 12, z + 2, { name: 'Windmühle', perm: true }); });
  for (const s of [1, -1]) quad(16, s > 0 ? 6 : -10, 5, 5, (x, z, w, d) => pillar(x, z, w, d, DECK, 'tower'));
  quad(18, 18, 1, 1, (x, z) => addGoal('shell', x, 1, z, { name: 'Perlmuschel', perm: true })); // in jeder Grotte
  addGoal('spring', 0, TOWN, 0, { name: 'Große Quelle', perm: true, r: 2 }); // in der Halle unter dem Leuchtturm; r: so weit reicht der Sockel, ohne Angabe 1
  for (let i = 0; i < BOMB.n; i++) addGoal('bomb', 0, 0, 0, { name: 'Farbbombe', face: -1 }); // Plätze werden im Spiel ausgelost
  each(-MID, -MID, N, N, (x, z, c) => { for (let y = 0; y < hgt[c]; y++) vox[id(x + MID, y, z + MID)] = 1; });
  for (const s of [1, -1]) {
    quad(7, s > 0 ? 6 : -8, 9, 3, (x, z, w, d) => span(x, z, w, d, DECK)); // Wachturm zum Hügel
    quad(17, s > 0 ? 11 : -15, 3, 5, (x, z, w, d) => span(x, z, w, d, DECK)); // Wachturm zum Eckturm
    quad(21, s > 0 ? 8 : -10, 3, 3, (x, z, w, d) => span(x, z, w, d, DECK)); // Wachturm zur Kuppel am Ufer
    quad(16, s > 0 ? 7 : -9, 5, 3, (x, z, w, d) => hole(x, z, w, d, TOWN, 3)); // Tor unter dem Wachturm
  }
  quad(9, -1, 4, 3, (x, z, w, d) => span(x, z, w, d, DECK)); // Hügel zur Großen Kuppel
  // ---------- Unter der Stadt ----------
  quad(16, 17, 5, 3, (x, z, w, d) => hole(x, z, w, d, TOWN, 4)); quad(17, 16, 3, 5, (x, z, w, d) => hole(x, z, w, d, TOWN, 4)); // begehbarer Eckturm
  quad(14, 14, 9, 9, (x, z, w, d) => hole(x, z, w, d, 1, 4)); // Grotte unter dem Eckturm
  quad(23, 17, 11, 3, (x, z, w, d) => hole(x, z, w, d, 1, 4)); quad(17, 23, 3, 11, (x, z, w, d) => hole(x, z, w, d, 1, 4)); // Ausgänge zum Strand
  quad(-13, 17, 27, 3, (x, z, w, d) => hole(x, z, w, d, 1, 4)); // Tunnel zur nächsten Grotte
  quad(11, 17, 3, 3, (x, z, w, d) => hole(x, z, w, d, 5, 1)); // Schacht in die Stadt
  // Große Halle auf Höhe der Stadt mit Empore ringsum; Tunnel führen von jeder Basis ebenerdig hindurch, die oberen Eingänge auf die Empore
  each(-8, -8, 17, 17, (x, z) => { if (Math.hypot(x, z) < 9) { hole(x, z, 1, 1, TOWN, 3); hole(x, z, 1, 1, TOWN + 4, 3); } });
  hole(-4, -4, 9, 9, TOWN + 3, 1); hole(-5, -5, 11, 11, TOWN + 7, 2); // Öffnung in der Empore und Kuppel
  quad(5, 5, 1, 1, (x, z) => { for (let y = TOWN; y < TOWN + 3; y++) vox[id(x + MID, y, z + MID)] = 1; }); // Säulen
  quad(8, -2, 13, 5, (x, z, w, d) => hole(x, z, w, d, TOWN, 3)); quad(8, -1, 3, 3, (x, z, w, d) => hole(x, z, w, d, TOWN + 4, 3));
  // ---------- Häuser ----------
  const top = (x0, z0, w, d) => { let m = 0, lo = 99; each(x0, z0, w, d, (x, z, c) => { m = Math.max(m, hgt[c]); lo = Math.min(lo, hgt[c]); }); return [m, lo]; };
  const cramped = (x0, z0, w, d) => { // Steht das Haus zu dicht vor einer Geländestufe?
    const side = (x, z, dx, dz) => wall(x + dx, z + dz, dx, dz, hgt[at2(x + dx, z + dz)], LANE) < LANE;
    for (let x = x0; x < x0 + w; x++) if (side(x, z0, 0, -1) || side(x, z0 + d - 1, 0, 1)) return true;
    for (let z = z0; z < z0 + d; z++) if (side(x0, z, -1, 0) || side(x0 + w - 1, z, 1, 0)) return true;
    return false;
  };
  // Aus vielen Plätzen den nehmen, der am besten an die Nachbarn anschließt: gleichmäßige Gassen statt großer Lücken
  const site = () => {
    let best = null, bs = -1;
    for (let i = 0; i < 1500; i++) {
      const w = 3 + (rand() * 3 | 0), d = 3 + (rand() * 3 | 0), a = (rand() - 0.5) * 1.57, r = 8 + rand() * 24;
      const x0 = Math.round(Math.cos(a) * r - w / 2), z0 = Math.round(Math.sin(a) * r - d / 2), g = LANE + 1;
      if (x0 + w > MID - g || Math.max(Math.abs(z0), Math.abs(z0 + d - 1)) > x0 - 2) continue; // im eigenen Viertel bleiben
      let ok = true, near = 0; each(x0 - LANE, z0 - LANE, w + 2 * LANE, d + 2 * LANE, (x, z, c) => { if (used[c] || (!hgt[c] && x >= x0 && x < x0 + w && z >= z0 && z < z0 + d)) ok = false; });
      if (!ok) continue;
      const [m, lo] = top(x0, z0, w, d); if (m - lo > 4 || cramped(x0, z0, w, d)) continue;
      each(x0 - g, z0 - g, w + 2 * g, d + 2 * g, (x, z, c) => { near += used[c]; });
      const q = near + rand() * 3; if (q > bs) { bs = q; best = [x0, z0, w, d, m]; }
    }
    return best;
  };
  const first = boxes.length;
  for (let n = 0, p; n < 15 && (p = site()); n++) {
    const [x0, z0, w, d, m] = p, h = m > TOWN + 4 ? 2 + (rand() * 2 | 0) : 3 + (rand() * 5 | 0);
    quad(x0, z0, w, d, (x, z, a, b) => pillar(x, z, a, b, m + h, 'house'));
    if (rand() < 0.45 && w > 3 && d > 3) { const o = rand() * 2 | 0; quad(x0, z0 + o, w - 2, d - 2, (x, z, a, b) => pillar(x, z, a, b, m + h + 2, 'upper')); }
    // Torbogen: Tunnel durch das Haus, mit begehbarer Decke
    else if (w >= 4 || d >= 4) { const [x, z, a, b] = w >= d ? [x0 + 1, z0, w - 2, d] : [x0, z0 + 1, w, d - 2]; quad(x, z, a, b, (i, j, e, f) => hole(i, j, e, f, m, 2)); }
  }
  // Brücken zwischen Dächern
  let bridges = 0;
  for (let i = first; i < boxes.length; i += 4) for (const B of boxes) for (const ax of [0, 1]) for (const back of [0, 1]) {
    const [P, Q] = back ? [B, boxes[i]] : [boxes[i], B]; if (P === Q || bridges >= 8) continue;
    const [a0, a1, b0, b1] = ax ? [P.z1, P.x0, Q.z0, Q.x0] : [P.x1, P.z0, Q.x0, Q.z0], len = b0 - a0, s0 = Math.max(a1, b1), s1 = Math.min(ax ? P.x1 : P.z1, ax ? Q.x1 : Q.z1), y = Math.min(P.top, Q.top), wd = Math.min(3, s1 - s0);
    if (len < 2 || len > 9 || wd < 2) continue;
    const [x, z, w, d] = ax ? [s0, a0, wd, len] : [a0, s0, len, wd]; let ok = true;
    quad(x, z, w, d, (X, Z, A, D) => each(X, Z, A, D, (u, v) => { for (let q = y - 3; q <= y + 1; q++) if (q < 0 || solid(u + MID, q, v + MID)) ok = false; })); if (!ok) continue;
    quad(x, z, w, d, (X, Z, A, D) => span(X, Z, A, D, y)); bridges++;
  }
  return { vox, rel, goals, bases };
}
function buildWorld(seed, name = 'insel') {
  const rand = rng(seed); return finishWorld(rand, name === 'insel' ? buildIsland(rand) : Karten.build(name, { N, H, MID, MIX, BOMBS: BOMB.n, turn }), Karten.get(name));
}
// Aus Würfeln, Zielen und Basen die begehbare Welt machen, auch für die Level der Kampagne (kampagne.js)
function finishWorld(rand, { vox, rel, goals, bases }, info) {
  const id = (x, y, z) => x + N * (z + N * y);
  const solid = (x, y, z) => x >= 0 && z >= 0 && y >= 0 && x < N && z < N && y < H && vox[id(x, y, z)] > 0;
  // ---------- Oberflächen: jede sichtbare Würfelseite ist ein Feld ----------
  const map = new Int32Array(N * N * H * 6).fill(-1), F = [];
  for (let y = 0; y < H; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (solid(x, y, z))
    for (let d = 0; d < 6; d++) {
      const D = DIRS[d]; if (d === 3 && y === 0) continue;
      if (!solid(x + D[0], y + D[1], z + D[2])) { map[id(x, y, z) * 6 + d] = F.length; F.push([x, y, z, d]); }
    }
  const nF = F.length, W = { map: info, N, H, vox, rel, solid, F, nF, goals, bases, id };
  W.dir = new Uint8Array(nF); W.c = new Float32Array(nF * 3); W.nb = new Int32Array(nF * 4).fill(-1); W.kind = new Uint8Array(nF * 4);
  W.walk = new Uint8Array(nF).fill(1); W.base = new Int8Array(nF).fill(-1); W.sky = new Uint8Array(nF); W.deco = new Uint8Array(nF);
  const at = (x, y, z, d) => (x < 0 || y < 0 || z < 0 || x >= N || y >= H || z >= N) ? -1 : map[id(x, y, z) * 6 + d];
  W.at = at; W.shape = W.kind; // Form der Kanten; quelle.js ändert nur, wohin sie führen (kind)
  F.forEach(([x, y, z, d], f) => {
    const n = DIRS[d]; W.dir[f] = d;
    W.c[f * 3] = x + n[0] * 0.5; W.c[f * 3 + 1] = y + n[1] * 0.5 + 0.5; W.c[f * 3 + 2] = z + n[2] * 0.5; // Boden liegt auf ganzen Höhen
    TANG[d].forEach((td, k) => {
      const t = DIRS[td], X = x + n[0] + t[0], Y = y + n[1] + t[1], Z = z + n[2] + t[2];
      let g, kind;
      if (solid(X, Y, Z)) { g = at(X, Y, Z, td ^ 1); kind = 1; }
      else if (solid(x + t[0], y + t[1], z + t[2])) { g = at(x + t[0], y + t[1], z + t[2], d); kind = 0; }
      else { g = at(x, y, z, td); kind = 2; }
      W.nb[f * 4 + k] = g; W.kind[f * 4 + k] = kind;
    });
    if (y === 0 && d !== 2) W.walk[f] = 0; // Kaimauer am Wasser
    let open = d !== 3; for (let q = y + n[1] + (d === 2 ? 0 : 1); open && q < H; q++) if (solid(x + n[0], q, z + n[2])) open = false;
    W.sky[f] = open ? (d === 2 ? 2 : 1) : 0;
    if (d !== 2 && d !== 3 && vox[id(x, y, z)] === 2) {
      const r = rel[id(x, y, z)], q = rand(), side = TANG[d].filter(t => t !== 2 && t !== 3).every(t => solid(x + DIRS[t][0], y, z + DIRS[t][2]));
      if (side && r % 2 === 1 && q < 0.6) W.deco[f] = 1; else if (side && r === 0 && q < 0.22) W.deco[f] = 2;
    }
  });
  for (const b of bases) {
    b.faces = []; if (b.start) { b.spawn = [at(...b.start)]; continue; } // Kampagne: nur ein Startfeld, keine Basis zum Auftanken
    for (let z = b.z - 2; z <= b.z + 2; z++) for (let x = b.x - 2; x <= b.x + 2; x++) { const f = at(x, b.y - 1, z, 2); W.base[f] = b.team; b.faces.push(f); if (x === b.x && z === b.z) W.walk[f] = 0; }
    b.spawn = b.faces.filter(f => W.walk[f]);
  }
  for (const g of goals) {
    g.pad = []; if (g.type === 'bomb') continue;
    for (let f = 0; f < nF; f++) if (W.dir[f] === 2) {
      const dx = Math.abs(W.c[f * 3] - g.x), dz = Math.abs(W.c[f * 3 + 2] - g.z);
      if (g.type === 'boat') { if (Math.hypot(dx, dz) < 4.1 && W.c[f * 3 + 1] === 1) g.pad.push(f); }
      else if (W.c[f * 3 + 1] === g.y) { const m = Math.max(dx, dz); const r = g.r || 1; if (m <= r) W.walk[f] = 0; else if (m === r + 1) g.pad.push(f); }
    }
  }
  W.low = new Uint8Array(nF); W.lows = []; for (let f = 0; f < nF; f++) if (W.c[f * 3 + 1] < FLOOD) { W.low[f] = 1; W.lows.push(f); } W.lows.sort((a, b) => W.c[a * 3 + 1] - W.c[b * 3 + 1]); // läuft bei Flut voll, von unten nach oben
  W.padOf = new Int8Array(nF).fill(-1); for (const g of goals) for (const f of g.pad) W.padOf[f] = g.id;
  // Laufweite ab Basis (für die Dauer des Rückteleports)
  W.dist = bases.map(b => {
    const d = new Int16Array(nF).fill(-1), q = b.spawn.slice(); q.forEach(f => d[f] = 0);
    for (let i = 0; i < q.length; i++) for (let k = 0; k < 4; k++) { const g = W.nb[q[i] * 4 + k]; if (g >= 0 && d[g] < 0 && W.walk[g] && (W.base[g] < 0 || W.base[g] === b.team)) { d[g] = d[q[i]] + 1; q.push(g); } }
    return d;
  });
  for (let f = 0; f < nF; f++) if (W.dist.every(d => d[f] < 0)) W.walk[f] = 0;
  W.around = f => { const [x, y, z] = F[f], o = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const g = i || j ? at(x + i, y, z + j, 2) : f; if (g >= 0 && W.walk[g] && W.base[g] < 0 && W.padOf[g] < 0) o.push(g); } return o; };
  const ring = f => { const [x, y, z] = F[f], o = W.around(f); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!o.includes(at(x + i, y, z + j, 2))) return false; return true; }; // rundherum begehbar
  W.spots = []; for (let f = 0; f < nF; f++) if (W.dir[f] === 2 && W.dist.every(d => d[f] > 11) && W.around(f).length > 14 && ring(f)) W.spots.push(f); // freie, ebene Plätze für Farbbomben, nicht direkt an einer Basis
  W.rev = new Uint8Array(nF * 4); for (let f = 0; f < nF; f++) for (let k = 0; k < 4; k++) { const g = W.nb[f * 4 + k]; if (g >= 0) for (let m = 0; m < 4; m++) if (W.nb[g * 4 + m] === f) W.rev[f * 4 + k] = m; }
  // ---------- Abgerundete Kanten ----------
  // Eine Ecke wird nur rund, wenn die acht Würfel ringsum eine saubere Kante oder Ecke bilden
  const soft = (x, y, z) => {
    let n = 0; const c = []; for (let i = 0; i < 8; i++) { const v = solid(x + (i & 1), y + (i >> 1 & 1), z + (i >> 2)); c.push(v); if (v) n++; }
    if (n === 1 || n === 7) return 1; if (n !== 2 && n !== 6) return 0;
    const w = c.map((v, i) => [v, i]).filter(a => a[0] === (n === 2)).map(a => a[1]), q = w[0] ^ w[1]; return q === 1 || q === 2 || q === 4 ? 1 : 0;
  };
  W.rad = new Uint8Array(nF * 4); // Radius an den Ecken (-u-v, +u-v, -u+v, +u+v)
  F.forEach(([x, y, z, d], f) => { const n = DIRS[d], a = DIRS[TANG[d][0]], b = DIRS[TANG[d][2]]; for (let i = 0; i < 4; i++) { const su = i & 1 ? 1 : -1, sv = i & 2 ? 1 : -1, p = [0, 1, 2].map(k => [x, y, z][k] + (n[k] + a[k] * su + b[k] * sv - 1) / 2); W.rad[f * 4 + i] = soft(...p); } });
  const plateau = t => { t = Math.max(0, Math.min(1, (t - ROUND) / (1 - 2 * ROUND))); return t * t * (3 - 2 * t); };
  // Punkt (u,v) in [-0.5,0.5] auf Feld f: gerundete Position in o[0..2], Normale in o[3..5]
  W.surf = (f, u, v, o) => {
    const d = W.dir[f], n = DIRS[d], a = DIRS[TANG[d][0]], b = DIRS[TANG[d][2]], R = W.rad, q = f * 4;
    let tu = 0, tv = 0, ru = 0, rv = 0, su = u > 0 ? 1 : -1, sv = v > 0 ? 1 : -1, cu = W.shape[q + (u > 0 ? 0 : 1)], cv = W.shape[q + (v > 0 ? 2 : 3)];
    if (cu) { const i = u > 0 ? 1 : 0, t = plateau(v + 0.5); ru = ROUND * (R[q + i] * (1 - t) + R[q + i + 2] * t); const e = 0.5 - Math.abs(u); if (e < ru) tu = Math.tan((1 - e / ru) * Math.PI / 4); }
    if (cv) { const i = v > 0 ? 2 : 0, t = plateau(u + 0.5); rv = ROUND * (R[q + i] * (1 - t) + R[q + i + 1] * t); const e = 0.5 - Math.abs(v); if (e < rv) tv = Math.tan((1 - e / rv) * Math.PI / 4); }
    const l = 1 / Math.hypot(1, tu, tv), r = Math.max(tu ? ru : 0, tv ? rv : 0), gu = cu === 1 ? -1 : 1, gv = cv === 1 ? -1 : 1;
    const U = tu ? su * (0.5 - ru * (1 - tu * l)) : u, V = tv ? sv * (0.5 - rv * (1 - tv * l)) : v, g = tu ? gu : gv, D = -g * r * (1 - l);
    for (let i = 0; i < 3; i++) { o[i] = W.c[f * 3 + i] + a[i] * U + b[i] * V + n[i] * D; o[i + 3] = (n[i] + a[i] * su * tu * gu + b[i] * sv * tv * gv) * l; }
    return o;
  };
  W.uv = (f, p) => { const d = W.dir[f], a = DIRS[TANG[d][0]], b = DIRS[TANG[d][2]]; let u = 0, v = 0; for (let i = 0; i < 3; i++) { const q = p[i] - W.c[f * 3 + i]; u += q * a[i]; v += q * b[i]; } return [Math.max(-0.5, Math.min(0.5, u)), Math.max(-0.5, Math.min(0.5, v))]; };
  W.sp = new Float32Array(nF * SS * 3); const o = [0, 0, 0, 0, 0, 0];
  for (let f = 0; f < nF; f++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { W.surf(f, i / (S - 1) - 0.5, j / (S - 1) - 0.5, o); const q = (f * SS + j * S + i) * 3; W.sp[q] = o[0]; W.sp[q + 1] = o[1]; W.sp[q + 2] = o[2]; }
  // Reihenfolge, in der Regen die Farbe auflöst: Flecken aus weichem Rauschen
  const B = 96, bk = Array.from({ length: B }, () => []);
  for (let f = 0; f < nF; f++) { const s = W.sky[f]; if (!s || W.base[f] >= 0) continue;
    for (let i = 0; i < SS; i++) { const q = (f * SS + i) * 3, x = W.sp[q], y = W.sp[q + 1], z = W.sp[q + 2]; if (s === 1 && noise3(x * 0.9 + 50, y * 0.9, z * 0.9) > 0.5) continue; const n = noise3(x * 2.3, y * 2.3, z * 2.3) * 0.65 + noise3(x * 0.4 + 9, y * 0.4, z * 0.4) * 0.35; bk[Math.max(0, Math.min(B - 1, n * B | 0))].push(q / 3); } }
  W.wash = bk.filter(b => b.length);
  return W;
}

// ---------- Ablauf einer Partie ----------
const PHASES = [
  { id: 'build', kind: 'calm', dur: 35, title: 'Erste Wege', text: 'Bahnt euch Wege zu euren Kuppeln. Sie stehen drüben bei den anderen Teams.' },
  { id: 'mix', kind: 'coop', dur: 80, title: 'Farben mischen', text: 'Jede Amphore braucht zwei Teams und steht weit weg von beiden. Eure Wege kreuzen sich!' },
  { id: 'flip', kind: 'comp', tide: 1, dur: 50, title: 'Die Stimmung kippt!', text: 'Jetzt gewinnt an jeder Amphore das Team mit der meisten Farbe.' },
  { id: 'heat', kind: 'heat', dur: 40, title: 'Mittagshitze', text: 'Alle Spuren sind festgebacken, neue Farbe hält nicht. Liefert über eure Wege: Jedes erreichbare Ziel zählt.' },
  { id: 'rain', kind: 'rain', dur: 16, title: 'Regenguss', text: 'Dünne Wege werden abgewaschen. Unter Brücken und Bögen bleibt Farbe trocken.' },
  { id: 'light', kind: 'coop', tide: 1, dur: 65, title: 'Sturmwarnung', text: 'Füllt gemeinsam den Leuchtturm, sonst trifft alle ein schweres Unwetter.' },
  { id: 'storm', kind: 'rain', tide: 1, dur: 16, title: 'Unwetter', text: 'Der Leuchtturm blieb dunkel. Selbst starke Wege leiden.' },
  { id: 'boats', kind: 'comp', dur: 60, title: 'Schiffe taufen', text: 'Wer ein Boot zuerst füllt, bekommt es.' },
  { id: 'rain2', kind: 'rain', dur: 14, title: 'Noch ein Schauer', text: 'Achtet auf euren Rückweg.' },
  { id: 'final', kind: 'comp', dur: 60, title: 'Letzter Anstrich', text: 'Eure Punkte haben den Leuchtturm schon vorgefüllt. Wer ihn zuerst voll hat, gewinnt!' },
];

const TIDE = { id: 'tide', kind: 'tide', title: 'Flut' };

class Game {
  constructor(opt = {}) {
    this.R = Object.assign({}, RULES, opt.rules);
    this.W = opt.world || buildWorld(opt.seed || 7, this.R.map);
    this.rand = rng((opt.seed || 7) * 31 + (opt.run || 0));
    const W = this.W, n = W.nF;
    // Farbe je Messpunkt: Team, Deckung (ab 128 gilt der Punkt als bemalt), Stärke, letzte Verstärkung
    this.own = new Int8Array(n * SS).fill(-1); this.amt = new Uint8Array(n * SS); this.lev = new Uint8Array(n * SS); this.tch = new Uint16Array(n * SS);
    this.area = new Float32Array(n * NT); this.tot = new Float32Array(n); this.lvl = new Float32Array(n); this.link = new Uint8Array(n * 4); this.thru = new Uint16Array(n * NT); this.lab = new Uint8Array(SS); this.stk = new Uint8Array(SS * 5); this.dirty = new Set(); this.fresh = new Set(); this.bursts = []; this.chg = new Float64Array((n >> 5) + 1).fill(-9); this.net = null; this.quiet = false; this.o6 = [0, 0, 0, 0, 0, 0]; this.bf = new Int32Array(64);
    this.count = ALL.map(() => 0); this.score = ALL.map(() => 0); this.events = []; this.t = 0; this.over = false;
    this.conn = ALL.map(() => new Uint8Array(n)); this.connT = 0;
    this.connE = ALL.map(() => new Uint8Array(n * 4)); this.G = new Float32Array(n * 4 + 4); this.prev = new Int32Array(n * 4 + 4); this.seen = new Int32Array(n * 4 + 4); this.stamp = 0; this.hf = new Int32Array(4096); this.hc = new Float64Array(4096);
    this.stats = { stuck: 0, rescue: 0, port: 0, coop: 0, washed: 0, cut: 0 };
    for (const b of W.bases) for (const f of b.faces) for (let i = 0; i < SS; i++) { const q = f * SS + i, x = W.sp[q * 3], z = W.sp[q * 3 + 2], d = Math.hypot(x - b.x, z - b.z) + (noise3(x * 1.7, 0, z * 1.7) - 0.5) * 0.5; this.own[q] = b.team; this.lev[q] = 3; this.amt[q] = Math.max(0, Math.min(255, (2.62 - d) * 1600 + 128)); this.fresh.add(f); this.dirty.add(f); }
    this.relink();
    this.snails = [];
    const order = ['tank', 'scout', 'mason', 'all'];
    for (let t = 0; t < NT; t++) {
      let roles = opt.comp ? opt.comp[t] : order.slice(0, this.R.teamSize); // comp: feste Rollen je Team, für Testspiele
      if (t === opt.team) { roles = [opt.role].concat(order.filter(r => r !== opt.role)).slice(0, this.R.teamSize); }
      roles.forEach((role, i) => this.snails.push(this.makeSnail(t, role, i, t === opt.team && i === 0)));
    }
    this.human = this.snails.find(s => s.human) || null;
    this.pi = -1; this.level = EBB; this.wetN = 0; this.bombT = 15; this.nextPhase();
  }
  makeSnail(team, role, i, human) {
    const W = this.W, b = W.bases[team], f = b.spawn[(i * 7 + 2) % b.spawn.length], r = ROLES[role];
    const cap = Math.round(this.R.tank * r.cap);
    const d = [MID - b.x, 0, MID - b.z], l = Math.hypot(d[0], d[2]);
    return { id: team * 4 + i, team, role, human, name: NAMES[team][i], cap, tank: cap, spd: r.speed, face: f, p: [W.c[f * 3], W.c[f * 3 + 1], W.c[f * 3 + 2]],
      h: [d[0] / l, 0, d[2] / l], wish: null, force: 0, why: '', still: 0, thick: false, act: false, slow: 0, moving: false, blocked: 0, distress: false, distressT: 0, port: 0, portDur: 0, giving: 0,
      mode: 'idle', path: null, pi: 0, goal: null, think: 0.4 + this.rand() * 1.5, mate: null };
  }
  hasHuman(t) { return this.snails.some(s => s.human && s.team === t); }
  setRole(s, role) { const r = ROLES[role]; s.role = role; s.spd = r.speed; const f = s.tank / s.cap; s.cap = Math.round(this.R.tank * r.cap); s.tank = f * s.cap; }
  toAI(s) { Object.assign(s, { human: false, wish: null, act: false, thick: false, mode: s.port > 0 ? 'port' : 'idle', path: null, pi: 0, goal: null, mate: null, think: this.rand() * 0.6, wait: 0, stuckT: 0, homeFail: 0 }); }
  emit(type, d) { this.events.push(Object.assign({ type }, d)); }
  get phase() { return PHASES[this.pi]; }
  get warn() { return WARN; }
  get alarm() { // was als Nächstes Wege oder Schnecken bedroht
    const n = PHASES[this.pi + 1], p = this.phase; if (this.over || !n || !p) return null;
    if (n.tide && !p.tide) return TIDE; return (n.kind === 'heat' || n.kind === 'rain') && p.kind !== 'rain' ? n : null;
  }
  get sea() { // Wasserstand, auf allen Rechnern aus Phase und Restzeit berechnet
    const p = this.phase; if (!p) return EBB; const q = PHASES[this.pi - 1], k = this.dur - this.left, up = p.tide ? (q && q.tide ? 1 : Math.min(1, k / 10)) : q && q.tide ? Math.max(0, 1 - k / 8) : 0; return EBB + (FLOOD - EBB) * up;
  }
  get tideIn() { let t = this.left; if (!this.phase || this.phase.tide) return 0; for (let i = this.pi + 1; i < PHASES.length; i++) { if (PHASES[i].tide) return t; t += PHASES[i].dur * this.R.time; } return 999; }
  wet(f) { return this.W.low[f] && this.W.c[f * 3 + 1] < this.level; }
  get coop() { return !!this.phase && this.phase.kind === 'coop'; }
  addScore(t, v, why, at) { if (this.over || (this.phase && this.phase.id === 'final')) return; // im Finale zählt nur noch der Leuchtturm
    this.score[t] = Math.max(0, this.score[t] + v); this.emit('score', { team: t, v, why, at }); }

  // ---------- Phasen ----------
  need(g) {
    const k = this.R.need * this.R.teamSize / 3;
    return Math.round(k * (g.type === 'bomb' ? BOMB.need : g.team >= 0 ? 40 + 20 * g.stage : g.type === 'shell' ? (g.owner < 0 ? 34 : 46) : g.type === 'spring' ? (g.owner < 0 ? 60 : 80) : g.perm ? (g.owner < 0 ? 28 : 42) : g.type === 'amph' ? 52 : g.type === 'light' ? (this.over || (this.phase && this.phase.id === 'final') ? head(Math.max(...this.score)) + REST : 120) : 55));
  }
  accepts(g, t) {
    const p = this.phase; if (!p || this.over || (g.type === 'shell' && this.level > 1)) return 0;
    if (g.type === 'bomb') return g.face < 0 || this.heat ? 0 : Math.max(0, this.need(g) - g.amt.reduce((a, b) => a + b, 0));
    if (p.id === 'heat') return g.type === 'boat' || (g.team >= 0 && g.team !== t) ? 0 : 999;
    if (p.id === 'final') return g.type === 'light' ? Math.max(0, this.need(g) - g.amt[t]) : 0;
    if (g.team >= 0) return g.team === t ? this.need(g) - g.amt[t] : 0;
    if (g.perm) return g.owner === t ? 0 : this.need(g) - g.amt[t];
    if (g.type === 'amph') { if (p.id === 'mix') return g.pair.includes(t) ? Math.max(0, this.need(g) - g.amt[t]) : 0; return p.id === 'flip' ? 999 : 0; }
    if (g.type === 'light') return p.id === 'light' ? Math.max(0, this.need(g) - g.amt[t]) : 0;
    return p.id === 'boats' && g.owner < 0 ? this.need(g) - g.amt[t] : 0;
  }
  nextPhase() {
    if (this.pi >= 0) this.endPhase(this.phase);
    this.pi++;
    if (this.phase && this.phase.id === 'storm' && this.lightOk) this.pi++;
    const p = this.phase;
    if (!p) { this.finish(); return; }
    this.left = this.dur = p.dur * (p.kind === 'rain' ? 1 : this.R.time); this.warned = false;
    const G = this.W.goals;
    if (p.id === 'mix' || p.id === 'flip') for (const g of G) if (g.type === 'amph') { g.amt = ALL.map(() => 0); g.done = false; }
    if (p.id === 'light' || p.id === 'final') for (const g of G) if (g.type === 'light') { g.amt = ALL.map(() => 0); g.done = false; g.owner = -1; if (p.id === 'final') { g.amt = ALL.map(t => this.start(t)); } }
    this.hot = ALL.map(() => 0); if (p.kind === 'heat') this.bursts = [];
    if (p.kind === 'rain') this.startRain(p);
    for (const s of this.snails) if (!s.human && s.mode !== 'stuck' && s.mode !== 'port') s.think = this.rand() * 0.8;
    this.emit('phase', { phase: p });
  }
  tide() { // Wasser steigt oder fällt; unter Wasser hält keine Farbe
    const W = this.W, L = W.lows, sea = this.level = this.sea; while (this.wetN && W.c[L[this.wetN - 1] * 3 + 1] >= sea) this.wetN--;
    this.quiet = true; for (; this.wetN < L.length && W.c[L[this.wetN] * 3 + 1] < sea; this.wetN++) { const f = L[this.wetN]; for (let q = f * SS; q < f * SS + SS; q++) if (this.amt[q]) this.put(q, f, -1, 0, 0); } this.quiet = false;
    if (sea > 1 && !this.drowned) { this.drowned = true; for (const g of W.goals) if (g.type === 'shell') { g.owner = -1; g.amt = ALL.map(() => 0); g.stage = 0; } } else if (sea <= 1) this.drowned = false;
  }
  sweep(s) { // ins Meer gespült: Die Möwe trägt die Schnecke zur Basis, langsamer als der Fußweg
    s.port = s.portDur = this.portTime(s) + 3; s.gull = true; s.tank = 0; s.wish = null; s.act = false; s.path = null; s.goal = null; s.mate = null; s.distress = false; s.mode = 'port'; this.stats.swept = (this.stats.swept || 0) + 1; this.emit('swept', { s });
  }
  // Farbbomben: Alle Teams füllen dieselbe Bombe, der letzte Rest entscheidet über die Farbe
  setBomb(g, f) {
    const W = this.W; if (g.face === f) return; if (g.face >= 0) { W.walk[g.face] = 1; for (const p of g.pad) W.padOf[p] = -1; }
    g.face = f; g.pad = []; g.amt = ALL.map(() => 0); if (f < 0) return;
    g.pad = W.around(f).filter(p => p !== f); for (const p of g.pad) W.padOf[p] = g.id; W.walk[f] = 0; g.x = W.c[f * 3]; g.y = W.c[f * 3 + 1]; g.z = W.c[f * 3 + 2]; this.emit('bomb', { g });
  }
  bombs(dt) {
    const W = this.W, B = W.goals.filter(g => g.type === 'bomb'); for (const g of B) if (g.face >= 0 && (this.heat || (W.low[g.face] && this.level > 1))) this.setBomb(g, -1); // In der Hitze hält keine Farbe, die Flut nimmt Bomben mit
    const g = B.find(b => b.face < 0); if (!g || this.heat || (this.bombT -= dt) > 0) return;
    for (let n = 0; n < 40; n++) {
      const f = W.spots[this.rand() * W.spots.length | 0], x = W.c[f * 3], y = W.c[f * 3 + 1], z = W.c[f * 3 + 2], far = (a, b, c, r) => Math.hypot(a - x, b - y, c - z) > r;
      if (this.tot[f] > 0.05 && n < 30 || (W.low[f] && this.tideIn < 45) || W.around(f).length < 15 || B.some(b => b.face >= 0 && !far(b.x, b.y, b.z, 14)) || this.snails.some(s => !far(...s.p, 4))) continue;
      this.setBomb(g, f); this.bombT = BOMB.every; return;
    }
    this.bombT = 1;
  }
  startRain(p) { // Regen löst Farbe in Flecken auf; Reihenfolge aus weichem Rauschen
    this.wash = this.W.wash; this.washB = 0; this.washI = 0; this.washD = 0; this.washT = this.wash.reduce((a, b) => a + b.length, 0); this.washN = p.id === 'storm' ? 2 : 1;
  }
  rain() {
    const to = this.washT * Math.max(0, Math.min(1, 1 - (this.left - 1) / (this.dur - 1))); this.quiet = true;
    while (this.washD < to && this.washB < this.wash.length) {
      const b = this.wash[this.washB]; if (this.washI >= b.length) { this.washB++; this.washI = 0; continue; }
      const q = b[this.washI++], f = q / SS | 0; this.washD++; if (!this.amt[q]) continue;
      const l = this.lev[q] - this.washN; if (this.amt[q] >= 128) this.stats.washed += WGT[q - f * SS]; if (l > 0) this.put(q, f, this.own[q], this.amt[q], l); else this.put(q, f, -1, 0, 0);
    }
    this.quiet = false;
  }
  endPhase(p) {
    const G = this.W.goals, rank = (g, pts) => {
      const o = ALL.filter(t => g.amt[t] > 0.5).sort((a, b) => g.amt[b] - g.amt[a]);
      o.forEach((t, i) => this.addScore(t, pts[i], g.name, g)); if (o.length) g.owner = o[0]; g.done = true;
    };
    if (p.id === 'mix') {
      const A = G.filter(g => g.type === 'amph'), n = A.filter(g => g.done).length;
      if (n === 4) { ALL.forEach(t => this.addScore(t, 30, 'Alle Mischfarben')); this.stats.coop++; }
      this.emit('result', { ok: n === 4, text: n === 4 ? 'Alle vier Mischfarben geschafft: 30 Punkte extra für jedes Team.' : n + ' von 4 Amphoren gefüllt. Der gemeinsame Bonus ist weg.' });
    }
    if (p.id === 'flip') for (const g of G) if (g.type === 'amph') { rank(g, [45, 20, 10, 5]); if (g.owner >= 0) this.burst(g, g.owner, 3, 2); }
    if (p.id === 'light') {
      const g = G[0]; this.lightOk = g.done; if (g.done) this.stats.coop++;
      ALL.forEach(t => this.addScore(t, g.done ? 60 : -30, g.done ? 'Leuchtturm' : 'Unwetter'));
      this.emit('result', { ok: g.done, text: g.done ? 'Der Leuchtturm strahlt: 60 Punkte für jedes Team, der Sturm zieht vorbei.' : 'Der Leuchtturm blieb dunkel: Alle verlieren 30 Punkte.' });
    }
    if (p.id === 'final') { G[0].owner = this.ranking()[0]; G[0].done = true; }
  }
  start(t) { return head(this.score[t]) * this.R.need * this.R.teamSize / 3; } // so viel Farbe bringt das Team mit seinen Punkten in den Leuchtturm mit
  ranking() { const g = this.W.goals[0]; return ALL.slice().sort((a, b) => (g.owner === b) - (g.owner === a) || g.amt[b] - g.amt[a] || this.score[b] - this.score[a]); } // Endstand nach Füllung des Leuchtturms
  finish() {
    this.over = true;
    this.total = this.count.map(Math.round);
    for (const g of this.W.goals) if (g.owner >= 0) this.burst(g, g.owner, g.type === 'light' ? 9 : 7, 2);
    this.emit('over', {});
  }

  // ---------- Farbe ----------
  put(q, f, t, a, l) { // einen Messpunkt setzen und Flächen mitzählen
    const i = q - f * SS, w = WGT[i], o = this.own[q];
    if (this.amt[q] >= 128) { this.area[f * NT + o] -= w; this.tot[f] -= w; this.count[o] -= w; this.lvl[f] -= w * this.lev[q]; }
    this.own[q] = t; this.amt[q] = a; this.lev[q] = l; if (a >= 128) { this.area[f * NT + t] += w; this.tot[f] += w; this.count[t] += w; this.lvl[f] += w * l; }
    this.fresh.add(f); this.dirty.add(f); if (this.film) this.film.add(f); this.chg[f >> 5] = this.t; if (this.net && !this.quiet) this.net.add(f);
  }
  near4(f, r, x, y, z) { // Felder rund um einen Punkt
    const W = this.W, b = this.bf; let n = 1; b[0] = f;
    for (let i = 0; i < n && i < 14; i++) for (let k = 0; k < 4; k++) { const g = W.nb[b[i] * 4 + k]; if (g < 0 || n > 60) continue; const c = g * 3, dx = W.c[c] - x, dy = W.c[c + 1] - y, dz = W.c[c + 2] - z; if (dx * dx + dy * dy + dz * dz > (r + 0.72) ** 2) continue; let j = 0; while (j < n && b[j] !== g) j++; if (j === n) b[n++] = g; }
    return n;
  }
  // Pinselabdruck genau unter der Schnecke; gibt die verbrauchte Farbe zurück
  brush(s) {
    if (this.heat) return 0;
    if (s.skip && this.onOwn(s)) return 0;
    const W = this.W, t = s.team, [u, v] = W.uv(s.face, s.p), o = W.surf(s.face, u, v, this.o6), x = o[0], y = o[1], z = o[2], ro = ROLES[s.role], r = BR * ro.wid * (0.93 + 0.14 * noise3(x * 2.2, y * 2.2, z * 2.2));
    const n = this.near4(s.face, r, x, y, z), sp = W.sp, add = s.role === 'mason' ? 2 : 1, now = this.t * 10 | 0, over = s.cutting; let c = 0, cut = 0;
    for (let i = 0; i < n; i++) {
      const f = this.bf[i]; if (W.base[f] >= 0 || this.wet(f)) continue;
      for (let j = 0, q = f * SS; j < SS; j++, q++) {
        const dx = sp[q * 3] - x, dy = sp[q * 3 + 1] - y, dz = sp[q * 3 + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > (r + 0.08) ** 2) continue;
        const a = Math.max(0, Math.min(255, ((r - Math.sqrt(d2)) / 0.16 + 0.5) * 255)) | 0, ca = this.amt[q], co = this.own[q], w = WGT[j], left = s.tank - c; if (!a) continue;
        if (ca >= 128 && co !== t) {
          if (!over) continue;
          if (a >= 128) { const k = w * INKCOST * this.R.over[this.lev[q]]; if (left < k) continue; c += k; cut += w; this.put(q, f, t, a, ro.lev); this.tch[q] = now; } else this.put(q, f, co, Math.min(ca, 255 - a), this.lev[q]);
        } else if (co !== t || a > ca) {
          if (a >= 128 && !(co === t && ca >= 128)) { const l = s.thick && left > 1 ? Math.min(3, ro.lev + add) : ro.lev, k = w * INKCOST * (add > 1 ? Math.min(2, l) : l); if (left < k) continue; c += k; this.put(q, f, t, a, l); this.tch[q] = now; }
          else if (a > ca) this.put(q, f, t, a, this.lev[q]);
        }
        if (s.thick && this.own[q] === t && this.amt[q] >= 128 && this.lev[q] < 3 && now - this.tch[q] > 15 && s.tank - c > 0.5) { c += w * INKCOST; this.put(q, f, t, this.amt[q], Math.min(3, this.lev[q] + add)); this.tch[q] = now; }
      }
    }
    s.tank = Math.max(0, s.tank - c); if (cut) { this.stats.cut += cut; s.slow = 0.25; } return c;
  }
  // Farbklecks rund um ein fertiges Ziel, breitet sich weich aus; fremde Farbe bleibt, außer eine Bombe färbt alles um
  burst(g, t, r, l, all) {
    const W = this.W, L = [];
    for (let f = 0; f < W.nF; f++) { if (W.base[f] >= 0) continue; const dx = W.c[f * 3] - g.x, dy = W.c[f * 3 + 1] - g.y, dz = W.c[f * 3 + 2] - g.z; if (dx * dx + dy * dy + dz * dz > (r + 2) ** 2) continue;
      for (let q = f * SS; q < f * SS + SS; q++) { const x = W.sp[q * 3], y = W.sp[q * 3 + 1], z = W.sp[q * 3 + 2], d = Math.hypot(x - g.x, y - g.y, z - g.z) + (noise3(x * 1.1, y * 1.1, z * 1.1) - 0.5) * 2.6 + (noise3(x * 3, y * 3, z * 3) - 0.5) * 0.8; if (d < r + 0.1) L.push([d, q, f]); } }
    L.sort((a, b) => a[0] - b[0]); this.bursts.push({ L, i: 0, t, r, l, k: 0, all }); this.emit('burst', { g, team: t, r, l });
  }
  animate(dt) {
    this.quiet = true;
    for (const b of this.bursts) { b.k += dt / 0.9; const R = b.r * (1 - (1 - Math.min(1, b.k)) ** 2); for (; b.i < b.L.length && b.L[b.i][0] <= R + 0.1; b.i++) { const [d, q, f] = b.L[b.i], a = Math.max(0, Math.min(255, (b.r - d) * 1275 + 128)) | 0; if (this.wet(f)) continue; const ca = this.amt[q], co = this.own[q];
      if (b.all && ca >= 128 && (co !== b.t || this.lev[q] < b.l)) { if (a >= 128) this.put(q, f, b.t, co === b.t ? Math.max(a, ca) : a, b.l); else if (co !== b.t) this.put(q, f, co, Math.min(ca, 255 - a), this.lev[q]); } else if (ca < 128 && a > ca) this.put(q, f, b.t, a, b.l); } }
    this.bursts = this.bursts.filter(b => b.i < b.L.length && b.k < 1.2); this.quiet = false; this.relink();
  }
  relink() { // welche Teams haben an welcher Feldkante durchgehende Farbe
    for (const f of this.fresh) for (let k = 0; k < 4; k++) { let m = 0; for (const e of EDGE[k]) { const q = f * SS + e; if (this.amt[q] >= 128) m |= 1 << this.own[q]; } this.link[f * 4 + k] = m; }
    for (const f of this.fresh) { const b = f * SS, L = this.lab; L.fill(0); this.thru.fill(0, f * NT, f * NT + NT);
      for (let i = 0; i < SS; i++) if (!L[i] && this.amt[b + i] >= 128) { const m = this.flood(f, i, 1); let x = 0; for (let k = 0; k < 4; k++) if (m >> k & 1) x |= m << (k * 4); this.thru[f * NT + this.own[b + i]] |= x; } }
    this.fresh.clear();
  }
  flood(f, i0, id) { // zusammenhängender Farbfleck innerhalb eines Feldes; liefert die berührten Kanten
    const b = f * SS, L = this.lab, K = this.stk, t = this.own[b + i0]; let n = 0, m = 0; K[n++] = i0; L[i0] = id;
    while (n) { const i = K[--n], x = i % S, y = i / S | 0; if (x === S - 1) m |= 1; if (!x) m |= 2; if (y === S - 1) m |= 4; if (!y) m |= 8;
      if (x < S - 1) n = this.fl(b, i + 1, t, id, n); if (x) n = this.fl(b, i - 1, t, id, n); if (y < S - 1) n = this.fl(b, i + S, t, id, n); if (y) n = this.fl(b, i - S, t, id, n); }
    return m;
  }
  fl(b, i, t, id, n) { if (!this.lab[i] && this.amt[b + i] >= 128 && this.own[b + i] === t) { this.lab[i] = id; this.stk[n++] = i; } return n; }
  patch(s) { this.lab.fill(0); if (this.W.base[s.face] === s.team) return 15; return this.at(s.face, s.p) === s.team ? this.flood(s.face, this.lq - s.face * SS, 1) : 0; }
  at(f, p) { const [u, v] = this.W.uv(f, p), q = f * SS + Math.round((v + 0.5) * (S - 1)) * S + Math.round((u + 0.5) * (S - 1)); this.lq = q; return this.amt[q] >= 128 ? this.own[q] : -1; }
  hugs(f, p, t, r) { // eigene Farbe höchstens r entfernt?
    const sp = this.W.sp, [u, v] = this.W.uv(f, p), o = this.W.surf(f, u, v, this.o6), x = o[0], y = o[1], z = o[2];
    for (let i = this.near4(f, r, x, y, z); i--;) for (let q = this.bf[i] * SS, e = q + SS; q < e; q++) if (this.amt[q] >= 128 && this.own[q] === t && Math.hypot(sp[q * 3] - x, sp[q * 3 + 1] - y, sp[q * 3 + 2] - z) < r) return true;
    return false;
  }
  open(s, f) { const b = this.W.base[f]; return f >= 0 && this.W.walk[f] && !this.wet(f) && (b < 0 || b === s.team); }
  onOwn(s) { return this.W.base[s.face] === s.team || this.at(s.face, s.p) === s.team; }
  // Geschätzte Farbkosten, um über Kante k ins Feld g zu kommen (für die Wegsuche)
  cost(s, f, k, g) {
    if (this.W.base[g] === s.team || this.link[f * 4 + k] >> s.team & 1) return 0;
    if (this.heat) return 1e6;
    const A = this.area, a = A[g * NT + s.team], fo = this.tot[g] - a, ro = ROLES[s.role], wh = Math.max(0, 0.9 - a - fo) * ro.wid * ro.lev;
    if (fo < 0.1) return wh; return wh + Math.min(0.85, fo) * ro.wid * this.R.over[Math.max(1, Math.min(3, Math.round(this.lvl[g] / (a + fo))))];
  }
  // ---------- Kriechen: läuft über jede Kante weiter, auch an Wand und Decke ----------
  move(s, dist) {
    const W = this.W, h = s.h, p = s.p; let blocked = false;
    for (let it = 0; it < 6 && dist > 1e-5; it++) {
      const f = s.face, T = TANG[W.dir[f]]; let best = dist, bk = -1;
      for (let k = 0; k < 4; k++) {
        const t = DIRS[T[k]], v = h[0] * t[0] + h[1] * t[1] + h[2] * t[2]; if (v < 1e-6) continue;
        const q = (p[0] - W.c[f * 3]) * t[0] + (p[1] - W.c[f * 3 + 1]) * t[1] + (p[2] - W.c[f * 3 + 2]) * t[2];
        const m = Math.max(0, (0.5 - q) / v); if (m < best) { best = m; bk = k; }
      }
      for (let i = 0; i < 3; i++) p[i] += h[i] * best; dist -= best;
      if (bk < 0) break;
      const g = W.nb[f * 4 + bk], td = T[bk], t = DIRS[td], n = DIRS[W.dir[f]], v = h[0] * t[0] + h[1] * t[1] + h[2] * t[2];
      if (!this.open(s, g)) {
        blocked = true; // am Rand entlanggleiten
        for (let i = 0; i < 3; i++) { p[i] -= t[i] * 0.002; h[i] -= v * t[i]; }
        const l = Math.hypot(h[0], h[1], h[2]); if (l < 0.25) { for (let i = 0; i < 3; i++) h[i] = h[i] / (l || 1); if (l < 1e-6) for (let i = 0; i < 3; i++) h[i] = t[i]; break; }
        for (let i = 0; i < 3; i++) h[i] /= l; dist *= l; continue;
      }
      const kind = W.kind[f * 4 + bk], to = kind === 0 ? t : kind === 1 ? n : [-n[0], -n[1], -n[2]];
      for (let i = 0; i < 3; i++) { h[i] += v * (to[i] - t[i]); p[i] += to[i] * 0.001; }
      s.face = g; if (W.hop) W.hop(s, f, g); // auf ein bewegliches Bauteil oder herunter (quelle.js)
    }
    // auf der Fläche halten
    const n = DIRS[W.dir[s.face]], e = [0, 1, 2].reduce((a, i) => a + (p[i] - W.c[s.face * 3 + i]) * n[i], 0);
    for (let i = 0; i < 3; i++) p[i] -= e * n[i];
    return blocked;
  }

  // Darf die Schnecke ein Stück in Richtung h? Fremde Farbe sperrt, ohne Farbe geht es nur auf der eigenen Spur.
  test(s, h, d) {
    s.cutting = false; const g = { team: s.team, face: s.face, p: s.p.slice(), h: h.slice(), ghost: true, tank: 0 };
    this.move(g, d + 0.02); let o = this.W.base[g.face] === s.team ? s.team : this.at(g.face, g.p); if (this.heat) return o === s.team ? '' : 'dry'; if (s.tank < (s.track ? 0.35 : 0.06) && o < 0) return 'empty'; // s.track: vorausberechnete Schnecke, daher etwas Reserve
    if (o >= 0 && o !== s.team) { s.wallLev = this.lev[this.lq]; return this.pass(s) ? '' : 'foreign'; }
    this.move(g, 0.12); o = this.W.base[g.face] === s.team ? s.team : this.at(g.face, g.p);
    if (o >= 0 && o !== s.team) { s.wallLev = this.lev[this.lq]; return this.pass(s) ? '' : 'foreign'; }
    return '';
  }
  pass(s) { return s.cutting = s.tank > (s.track ? 0.6 : 0.3); } // übermalen kostet viel und bremst
  get heat() { return !!this.phase && this.phase.kind === 'heat'; }
  ahead(s) { // Liegt die eigene Spur schon vor der Schnecke? Dann kriecht sie gratis und malt nicht nach
    if (!this.onOwn(s)) return false; const g = { team: s.team, face: s.face, p: s.p.slice(), h: s.h.slice() }; this.move(g, BR * ROLES[s.role].wid * 1.1 + 0.06); return this.onOwn(g);
  }
  go(s, dist) {
    const n = DIRS[this.W.dir[s.face]], h = s.h, c = [n[1] * h[2] - n[2] * h[1], n[2] * h[0] - n[0] * h[2], n[0] * h[1] - n[1] * h[0]]; let why = '';
    for (const a of [0, 0.5, -0.5, 0.95, -0.95, 1.3, -1.3]) { // sonst an der Farbkante entlanggleiten
      const q = a ? h.map((v, i) => v * Math.cos(a) + c[i] * Math.sin(a)) : h, w = this.test(s, q, dist); if (!a) why = w; if (w) continue;
      s.h = q.slice(); this.move(s, dist * Math.cos(a)); s.skip = !s.thick && !s.cutting && this.ahead(s); const used = this.brush(s); if (s.track) s.track(dist * Math.cos(a), used); return Math.abs(a) > 1 ? why : '';
    }
    return why;
  }

  // ---------- Schritt ----------
  mark() { for (const s of this.snails) { const l = s.last || (s.last = [0, 0, 0, 0]); l[0] = s.face; l[1] = s.p[0]; l[2] = s.p[1]; l[3] = s.p[2]; } } // Lage vor dem Schritt, damit das Bild dazwischen mischen kann
  step(dt) {
    if (this.over) return;
    this.t += dt; if (this.phase.id !== 'final') this.left -= dt; // das Finale hat keine Uhr
    if (this.phase.kind === 'rain') this.rain();
    this.tide(); this.bombs(dt);
    const nx = PHASES[this.pi + 1];
    if (!this.warned && this.left < (this.alarm ? WARN : 10) && nx && this.phase.kind !== 'rain') { this.warned = true; this.emit('soon', { phase: nx }); }
    if (this.left <= 0 || (this.phase.id === 'final' && this.W.goals[0].owner >= 0)) { this.nextPhase(); if (this.over) return; }
    this.connT -= dt; if (this.connT <= 0) { this.connT = 0.4; this.connect(); }
    for (const s of this.snails) { this.stepSnail(s, dt); if (this.phase.id === 'final' && this.W.goals[0].owner >= 0) break; }
    this.animate(dt);
  }
  connect() {
    const W = this.W;
    for (let t = 0; t < NT; t++) {
      const c = this.conn[t], E = this.connE[t], q = []; c.fill(0); E.fill(0); const add = (f, k) => { const e = f * 4 + k; if (!E[e]) { E[e] = 1; c[f] = 1; q.push(e); } };
      for (const f of W.bases[t].faces) for (let k = 0; k < 4; k++) add(f, k);
      for (let i = 0; i < q.length; i++) { const e = q[i], f = e >> 2, k = e & 3, g = W.nb[e], m = this.thru[f * NT + t] >> (k * 4) & 15; for (let j = 0; j < 4; j++) if (m >> j & 1) add(f, j); if (g >= 0 && W.walk[g] && this.link[e] >> t & 1) add(g, W.rev[e]); }
    }
    for (const s of this.snails) { const m = this.patch(s); s.lk = W.base[s.face] === s.team || [0, 1, 2, 3].some(k => m >> k & 1 && this.connE[s.team][s.face * 4 + k]); }
  }
  near(a, b, r) { return Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) < r; }
  stepSnail(s, dt) {
    const W = this.W;
    s.giving = 0; s.slow = Math.max(0, s.slow - dt); s.blocked = Math.max(0, s.blocked - dt);
    if (W.base[s.face] === s.team && s.tank < s.cap) { s.tank = Math.min(s.cap, s.tank + s.cap * 0.75 * dt); if (s.tank >= s.cap) this.emit('full', { s }); }
    if (s.distress) { s.distressT += dt; if (W.base[s.face] === s.team || (s.tank >= 6 && s.distressT > 1) || (s.human && s.lk)) s.distress = false; }
    if (!s.human) this.think(s, dt);
    if (!s.gull && this.level > 1 && s.p[1] < this.level - 0.1 && W.low[s.face]) this.sweep(s);
    // Rückteleport: immer langsamer als zu Fuß
    if (s.port > 0) {
      if (!s.gull && (s.wish || (s.drive && s.q.length))) { s.port = 0; this.emit('portStop', { s }); }
      else {
        s.port -= dt; s.moving = false;
        if (s.port <= 0) { const b = W.bases[s.team], f = b.spawn[this.rand() * b.spawn.length | 0]; s.face = f; for (let i = 0; i < 3; i++) s.p[i] = W.c[f * 3 + i]; s.h = [1, 0, 0]; s.port = 0; if (s.gull) s.tank = 0; else this.stats.port++; s.gull = false; s.path = null; s.mode = 'idle'; s.distress = false; this.emit('ported', { s }); }
        return;
      }
    }
    s.moving = false;
    if (s.drive) s.drive(dt); else this.crawl(s, dt);
    if (s.act) this.actOn(s, dt);
  }
  crawl(s, dt) {
    const W = this.W;
    if (s.wish) {
      const l = Math.hypot(...s.wish);
      if (l > 0.01) {
        const n = DIRS[W.dir[s.face]], d = s.wish[0] * n[0] + s.wish[1] * n[1] + s.wish[2] * n[2], h = [0, 1, 2].map(i => s.wish[i] - d * n[i]), m = Math.hypot(...h);
        if (m > 0.01) {
          s.h = h.map(v => v / m); s.face0 = s.h.slice();
          const mine = this.onOwn(s); let v = this.R.speed * s.spd * (mine ? 1.25 : 1) * (s.slow > 0 ? [1, 0.6, 0.45, 0.32][s.wallLev || 1] : 1);
          if (!s.human && !this.hasHuman(s.team)) v *= this.R.enemySpeed;
          s.why = ''; let d = v * dt; while (d > 1e-4 && !s.why) { const e = Math.min(d, 0.12); s.why = this.go(s, e); d -= e; }
          if (s.why) { if (s.blocked <= 0) this.emit(s.why === 'empty' ? 'empty' : 'wall', { s }); s.blocked = 0.5; s.bwhy = s.why; }
          if (s.human || this.rand() < 0.2) this.emit('paint', { s, over: s.slow > 0, thick: s.thick, mine });
          s.moving = true;
        }
      }
    }
  }
  // Farbe abgeben: an ein Ziel oder an eine Mitspielerin
  actOn(s, dt) {
    if (s.tank <= 0) return;
    const m = this.snails.filter(o => o !== s && o.team === s.team && o.tank < o.cap - 1 && this.near(s, o, 2.2) && (o.distress || W0(this, s) < 0)).sort((a, b) => b.distress - a.distress)[0];
    if (m) {
      const v = Math.min(s.tank, 22 * dt, m.cap - m.tank); s.tank -= v; m.tank += v; s.giving = 2; m.got = (m.got || 0) + v;
      if (m.distress && m.tank >= 6) { m.distress = false; this.stats.rescue++; this.addScore(s.team, 5, 'Rettung', { x: m.p[0], y: m.p[1], z: m.p[2] }); this.emit('rescued', { s, m }); }
      return;
    }
    const gi = this.W.padOf[s.face]; if (gi < 0) return;
    const g = this.W.goals[gi], room = this.accepts(g, s.team); if (room <= 0) return;
    if (this.heat) { const v = Math.min(s.tank, 18 * dt), h = this.hot; s.tank -= v; s.giving = 1; h[s.team] += v; const per = 10 * this.R.need; if (h[s.team] >= per) { h[s.team] -= per; this.addScore(s.team, 4, 'Lieferung', g); } return; }
    const v = Math.min(s.tank, 18 * dt, room); s.tank -= v; g.amt[s.team] += v; s.giving = 1;
    const need = this.need(g), full = g.amt[s.team] >= need - 0.01, id = this.phase.id;
    if (g.type === 'bomb') { if (this.accepts(g, s.team) < 0.01) { this.stats.bomb = (this.stats.bomb || 0) + 1; this.burst(g, s.team, BOMB.r, 2, true); this.setBomb(g, -1); } }
    else if (g.perm && full) { g.owner = s.team; g.amt = ALL.map(() => 0); this.addScore(s.team, g.team >= 0 ? (g.far ? 45 : 30) + 10 * g.stage : g.type === 'shell' ? 40 : g.type === 'spring' ? 60 : 25, g.name, g); g.stage++; this.burst(g, s.team, g.type === 'spring' ? 7 : 4, 2); this.emit('done', { g }); }
    else if (id === 'final' && full) { g.owner = s.team; this.emit('done', { g }); }
    else if (g.type === 'boat' && full) { g.owner = s.team; g.done = true; this.addScore(s.team, 45, 'Boot', g); this.burst(g, s.team, 3, 2); this.emit('done', { g }); if (W1(this, 'boat')) this.left = Math.min(this.left, WARN); }
    else if (id === 'mix' && g.type === 'amph' && !g.done && g.pair.every(t => g.amt[t] >= need - 0.01)) { g.done = true; g.pair.forEach(t => this.addScore(t, 40, g.name, g)); this.emit('done', { g }); if (W1(this, 'amph')) this.left = Math.min(this.left, 4); }
    else if (id === 'light' && g.type === 'light' && !g.done && g.amt.every(a => a >= need - 0.01)) { g.done = true; this.emit('done', { g }); this.left = Math.min(this.left, 3); }
  }
  callHelp(s) { if (!s.distress && !s.gull && this.W.base[s.face] !== s.team) { s.distress = true; s.distressT = 0; this.stats.stuck++; this.emit('distress', { s }); } }
  portTime(s) { return 6 + 1.6 * Math.max(0, this.W.dist[s.team][s.face]) / (this.R.speed * s.spd); }
  startPort(s) { if (s.port > 0 || this.W.base[s.face] === s.team) return; s.port = s.portDur = this.portTime(s); s.wish = null; this.emit('port', { s }); }

  // ---------- Computergegner und Mitspieler ----------
  // Günstigster Weg über alle Flächen; lam = wie teuer Farbe gegenüber Zeit ist
  // Ist der Ort bekannt (Feld oder Basis), sucht sie zuerst in dessen Richtung, statt die ganze Insel abzusuchen
  plan(s, target, lam) {
    const dry = this.level > 1 || (this.tideIn < 22 && !W0l(this, s)), W = this.W, G = this.G, prev = this.prev, seen = this.seen, st = ++this.stamp, t = s.team, m0 = this.patch(s), S0 = W.nF * 4;
    // Läuft oft und lange: alles, was sich unterwegs nicht ändert, vorab holen und den Haufen in festen Feldern halten
    const nb = W.nb, walk = W.walk, base = W.base, low = W.low, kind = W.kind, rev = W.rev, area = this.area, tot = this.tot, lvl = this.lvl, link = this.link, thru = this.thru, over = this.R.over, heat = this.heat, ro = ROLES[s.role], wid = ro.wid, s0 = s.face, num = typeof target === 'number', home = target === 'home', C = W.c, B = W.bases[t], aim = num || home, ax = num ? C[target * 3] : B.x, ay = num ? C[target * 3 + 1] : B.y, az = num ? C[target * 3 + 2] : B.z, near = home ? 4 : 0;
    // Restkosten, die mindestens noch anfallen: 0,8 je Feld geradeaus, 0,592 je Feld im Zickzack
    const rest = f => { if (!aim) return 0; const x = Math.abs(C[f * 3] - ax), y = Math.abs(C[f * 3 + 1] - ay), z = Math.abs(C[f * 3 + 2] - az), M = Math.max(x, y, z), R = x + y + z - M; return Math.max(0, (M > R ? 0.8 * M + 0.384 * R : 0.592 * (M + R)) - 0.8 * near); };
    let hf = this.hf, hc = this.hc, hn = 0;
    const push = (f, c) => { if (hn === hf.length) { const a = new Int32Array(hn * 2), b = new Float64Array(hn * 2); a.set(hf); b.set(hc); this.hf = hf = a; this.hc = hc = b; } let i = hn++; while (i) { const q = i - 1 >> 1; if (hc[q] <= c) break; hf[i] = hf[q]; hc[i] = hc[q]; i = q; } hf[i] = f; hc[i] = c; };
    G[S0] = 0; seen[S0] = st; prev[S0] = -1; push(S0, rest(s0)); let end = -1; const face = e => e === S0 ? s0 : e >> 2;
    const dear = (sum, n) => over[Math.max(1, Math.min(3, Math.round(sum / n)))];
    // Kosten von Zustand e über Kante k: gratis, wenn der eigene Fleck beide Kanten verbindet
    const step = (e, k) => {
      const f = face(e), g = nb[f * 4 + k], own = link[f * 4 + k] >> t & 1; let c = 0;
      if (base[g] !== t && !own) { // wie cost()
        if (heat) c = 1e6; else { const a = area[g * NT + t], fo = tot[g] - a, wh = Math.max(0, 0.9 - a - fo) * wid * ro.lev; c = fo < 0.1 ? wh : wh + Math.min(0.85, fo) * wid * dear(lvl[g], a + fo); }
      }
      if (!(base[f] === t || (e === S0 ? m0 >> k & 1 : thru[f * NT + t] >> ((e & 3) * 4 + k) & 1))) { const a = area[f * NT + t], fo = tot[f] - a; if (own || a > 0.05) c += heat ? 1e6 : fo > 0.08 ? 0.5 * wid * dear(lvl[f], a + fo) : 0.35; }
      return c;
    };
    while (hn) {
      const e = hf[0], c = hc[0]; if (--hn) { const lf = hf[hn], lc = hc[hn]; let i = 0; for (;;) { let j = 2 * i + 1; if (j >= hn) break; if (j + 1 < hn && hc[j + 1] < hc[j]) j++; if (hc[j] >= lc) break; hf[i] = hf[j]; hc[i] = hc[j]; i = j; } hf[i] = lf; hc[i] = lc; }
      const f = face(e), far = rest(f), sofar = G[e]; if (c > sofar + far + 1e-4) continue;
      if (num ? f === target : home ? base[f] === t : target(f)) { end = e; break; }
      for (let k = 0; k < 4; k++) {
        if (e !== S0 && k === (e & 3)) continue; const g = nb[f * 4 + k]; if (g < 0 || !walk[g] || (base[g] >= 0 && base[g] !== t) || (low[g] && (dry || this.wet(g)))) continue;
        const pc = step(e, k); if (pc > 1e5) continue; const turn = e !== S0 && kind[f * 4 + k] === 0 && k !== (e & 3 ^ 1), nc = sofar + (turn ? 0.74 : 1) * (pc ? 1 : 0.8) + pc * lam, h = g * 4 + rev[f * 4 + k];
        if (seen[h] !== st || nc < G[h] - 1e-4) { seen[h] = st; G[h] = nc; prev[h] = e; push(h, nc + rest(g)); }
      }
    }
    if (end < 0) return null;
    const path = []; let paint = 0; for (let e = end; e >= 0; e = prev[e]) { path.push(face(e)); const p = prev[e]; if (p >= 0) paint += step(p, rev[e]) * 1.1; }
    path.reverse(); path.paint = paint; return path;
  }
  setPath(s, path, mode) { s.path = path; s.pi = 0; s.mode = mode; }
  goHome(s) {
    if (this.heat && !s.lk) { this.setPath(s, null, 'wait'); return; }
    s.goal = null; s.thick = false;
    const p = this.plan(s, 'home', 3);
    if (p && p.paint <= s.tank + 0.8 && !(s.homeFail > 2)) { const end = this.W.bases[s.team].spawn; this.setPath(s, p, 'home'); s.homeSpot = end[this.rand() * end.length | 0]; }
    else { this.setPath(s, null, 'stuck'); if (!(this.t - s.lastStuck < 9)) s.wait = 0; s.homeFail = 0; this.callHelp(s); }
  }
  flee(s) { // vor der Flut nach oben, notfalls ohne Rückweg
    s.goal = null; s.thick = false; const p = this.plan(s, f => !this.W.low[f], 0.3); if (p && p.length > 1 && p.paint <= s.tank + 1) this.setPath(s, p, 'flee'); else this.goHome(s);
  }
  choose(s) {
    const W = this.W, mates = this.snails.filter(o => o !== s && o.team === s.team);
    if (this.heat && !s.lk) return this.goHome(s);
    // 1. Festsitzende Mitspielerinnen retten
    const cry = this.heat ? [] : mates.filter(m => m.distress && m.distressT > 0.6 && this.snails.filter(o => o !== s && o.mate === m && o.mode === 'rescue').length < 1)
      .sort((a, b) => (b.human - a.human));
    for (const m of cry) {
      const D = o => Math.hypot(o.p[0] - m.p[0], o.p[1] - m.p[1], o.p[2] - m.p[2]) + (o.tank < 15 ? 25 : 0);
      if (mates.some(o => !o.human && o !== m && o.mode !== 'stuck' && o.mode !== 'port' && o.mode !== 'rescue' && D(o) < D(s))) continue;
      if (s.tank < 15 && W.base[s.face] !== s.team) { if (s.lk) return this.goHome(s); continue; }
      const p = this.plan(s, m.face, 0.8);
      if (p && p.paint < s.tank - 6) { s.mate = m; s.goal = null; s.thick = false; this.setPath(s, p, 'rescue'); return; }
    }
    s.mate = null;
    if (W0l(this, s) && this.tideIn < 28) return this.flee(s);
    // 2. Auftanken
    if (s.tank < s.cap * 0.3 || (W.base[s.face] === s.team && s.tank < s.cap - 0.5)) { if (W.base[s.face] === s.team) { s.path = null; s.mode = 'idle'; return; } return this.goHome(s); }
    // 3. Gegnerischen Weg kappen
    const hot = this.alarm && this.alarm.kind === 'heat' && this.left < 30; // vor der Mittagshitze lohnt sich das Kappen besonders
    if ((this.phase.kind === 'comp' || hot) && s.role === 'scout' && this.rand() < (hot ? 0.8 : 0.3)) {
      const e = ALL.filter(t => t !== s.team).sort((a, b) => this.score[b] - this.score[a])[0]; let best = -1, bd = 1e9;
      for (let i = 0; i < 300; i++) { const f = this.rand() * W.nF | 0; if (this.area[f * NT + e] < 0.5 || W.base[f] >= 0 || this.lvl[f] > 2.2 || !this.conn[e][f]) continue; const d = Math.hypot(W.c[f * 3] - s.p[0], W.c[f * 3 + 2] - s.p[2]) + Math.abs(W.dist[e][f] - 8); if (d < bd) { bd = d; best = f; } }
      if (best >= 0) { const p = this.plan(s, best, 0.6); if (p && p.paint < s.tank - 5) { s.thick = false; s.goal = null; const n = p.length - 1; if (n > 0) for (let k = 0; k < 4; k++) if (W.nb[p[n] * 4 + k] === p[n - 1]) { const x = W.nb[p[n] * 4 + (k ^ 1)]; if (x >= 0 && this.open(s, x)) p.push(x); } return this.setPath(s, p, 'cut'); } }
    }
    // 4. Farbe zu einem Ziel bringen
    let best = null, bu = 0;
    for (const g of W.goals) {
      const room = this.accepts(g, s.team); if (room <= 0.5 || (this.heat && !g.pad.some(f => this.conn[s.team][f] && this.area[f * NT + s.team] > 0.2)) || (W.low[g.pad[0]] && this.tideIn < 45)) continue;
      const w = g.type === 'bomb' ? (this.phase.id === 'final' ? 0.6 : s.role === 'scout' ? 2 : 1.3) : g.team >= 0 ? (g.far ? 2.4 : 1.7) : g.type === 'shell' ? 1.8 : g.type === 'spring' ? (g.owner < 0 ? 3 : 1.6) : g.perm ? (g.owner < 0 ? 1 : 0.55) : this.coop ? 4 : 3.2, d = Math.hypot(g.x - s.p[0], (g.y - s.p[1]) * 1.5, g.z - s.p[2]);
      const coming = mates.filter(m => m.goal === g).reduce((a, m) => a + m.tank, 0);
      const u = w * (0.75 + 0.5 * this.rand()) / (d + 9) / (1 + 0.5 * mates.filter(m => m.goal === g).length) * (coming > room ? 0.25 : 1);
      if (u > bu) { bu = u; best = g; }
    }
    if (!best) { s.wish = null; if (W.base[s.face] !== s.team) return this.goHome(s); s.mode = 'idle'; return; }
    const pads = best.pad.filter(f => !this.heat || (this.conn[s.team][f] && this.area[f * NT + s.team] > 0.2)).map(f => [f, Math.hypot(W.c[f * 3] - s.p[0], W.c[f * 3 + 2] - s.p[2])]).sort((a, b) => a[1] - b[1]).slice(0, 5), pad = pads[this.rand() * pads.length | 0][0];
    s.thick = false; const p = this.plan(s, pad, this.coop ? 1.6 : 0.9); if (!p) { s.mode = 'idle'; return; }
    s.goal = best; this.setPath(s, p, 'go'); s.lay = s.role === 'mason';
  }
  think(s, dt) {
    const W = this.W; s.think -= dt; s.act = false; s.wish = null;
    if (s.mode === 'port') { if (s.port <= 0) s.mode = 'idle'; return; }
    if (s.mode === 'wait') { if (!this.heat) s.mode = 'idle'; else if (this.portTime(s) < this.left - 6) { this.startPort(s); s.mode = 'port'; } return; }
    if (s.mode === 'stuck') {
      s.lastStuck = this.t;
      s.wait += dt;
      if (s.think <= 0) {
        s.think = 1; const p = this.plan(s, 'home', 3);
        if (p && p.paint <= s.tank + 0.3 && s.wait > 1.5 && (s.wait < 4 || s.tank > 4)) { s.distress = false; this.setPath(s, p, 'home'); return; }
        if (s.tank >= 10 && !s.distress) { s.mode = 'idle'; return; }
        const help = this.snails.some(o => o.mate === s && o.mode === 'rescue') || (this.hasHuman(s.team) && s.wait < 25);
        if (s.wait > 12 && !help || s.wait > 45) { this.startPort(s); s.mode = 'port'; }
        else if (!s.distress) this.callHelp(s);
      }
      return;
    }
    // unterwegs auf Hilferufe hören
    if (s.think <= 0 && s.mode !== 'rescue') {
      s.think = 0.7 + this.rand() * 0.5;
      if (s.mode === 'idle' || this.snails.some(m => m !== s && m.team === s.team && m.distress && !this.snails.some(o => o.mate === m && o.mode === 'rescue'))) { const old = [s.mode, s.path, s.pi, s.goal, s.lay]; this.choose(s); if (old[0] !== 'idle' && s.mode === 'go') [s.mode, s.path, s.pi, s.goal, s.lay] = old; }
    }
    if (s.mode !== 'flee' && s.mode !== 'stuck' && W.low[s.face] && this.tideIn < 28 && !(s.fled > this.t)) { s.fled = this.t + 3; this.flee(s); }
    if (s.mode === 'idle') return;
    if (s.mode === 'go' && (!s.goal || this.accepts(s.goal, s.team) <= 0)) { this.choose(s); if (s.mode !== 'go') return; }
    if (s.mode === 'rescue') {
      const m = s.mate;
      if (!m || (!m.distress && (m.tank > m.cap * 0.45 || !this.near(s, m, 3)))) { s.mate = null; s.mode = 'idle'; s.think = 0; return; }
      if (this.near(s, m, 1.7)) { if (s.tank > 5) { s.act = true; return; } s.mate = null; return this.goHome(s); }
    }
    if (s.mode === 'go' && s.pi >= s.path.length - 1) {
      const keep = s.lk ? 1.5 : 5;
      if (s.tank > keep) { s.act = true; return; }
      return this.goHome(s);
    }
    if (!s.path) { s.mode = 'idle'; return; }
    if (s.pi >= s.path.length - 1) {
      if (s.mode === 'home') { if (s.homeSpot >= 0 && s.face !== s.homeSpot && s.tank < s.cap) { const p = this.plan(s, s.homeSpot, 1); s.homeSpot = -1; if (p && p.length > 1) { this.setPath(s, p, 'home'); return; } } if (s.tank < s.cap - 0.5) return; }
      s.mode = 'idle'; s.think = this.rand() * 0.3; return;
    }
    // Pfad folgen: von Kante zu Kante, möglichst auf der eigenen Spur
    const P = s.path, i0 = P.indexOf(s.face, Math.max(0, s.pi - 1)); if (i0 >= 0) s.pi = i0;
    s.force = Math.max(0, (s.force || 0) - dt); s.still = s.moving ? Math.max(0, (s.still || 0) - dt) : (s.still || 0) + dt; s.stuckT = (s.stuckT || 0) + dt;
    if (!s.lastP || Math.hypot(s.p[0] - s.lastP[0], s.p[1] - s.lastP[1], s.p[2] - s.lastP[2]) > 0.35) { s.lastP = s.p.slice(); s.stuckT = 0; }
    if (s.blocked > 0 && s.bwhy === 'foreign') { if (s.tank < 2) { s.blocked = 0; if (s.mode === 'home') s.homeFail = (s.homeFail || 0) + 1; return this.goHome(s); } s.force = 0.5; }
    if (s.stuckT > 1.4) { s.stuckT = 0; if (s.mode === 'home') s.homeFail = (s.homeFail || 0) + 1; return this.goHome(s); }
    if (s.pi >= P.length - 1) return;
    const f = P[s.pi], g = P[s.pi + 1]; let k = 0; while (k < 4 && W.nb[f * 4 + k] !== g) k++;
    const pc = this.cost(s, f, k, g); if (s.mode === 'go' && s.tank < 3 && pc > 0.3) return this.goHome(s);
    const T = TANG[W.dir[f]], t = DIRS[T[k]], e = k < 2 ? DIRS[T[2]] : DIRS[T[0]]; const pm = s.face === f && this.patch(s) >> k & 1; let sum = 0, cnt = 0, bd = 9, free = 0;
    for (let i = 0; i < S; i++) { const q = f * SS + EDGE[k][i], x = i / (S - 1) - 0.5, o = this.amt[q] >= 128 ? this.own[q] : -1; if (o === s.team) { if (!pm || this.lab[EDGE[k][i]] || W.base[f] >= 0) { sum += x; cnt++; } } else if (o < 0 && Math.abs(x) < bd) { bd = Math.abs(x); free = x; } }
    const x = Math.max(-0.42, Math.min(0.42, cnt ? sum / cnt : bd < 9 ? free : 0));
    const inn = s.face === f ? 0.56 : 0.45, w = [0, 1, 2].map(i => W.c[f * 3 + i] + t[i] * inn + e[i] * x - s.p[i]);
    s.thick = s.force > 0 || (s.mode === 'go' && s.lay && s.tank > s.cap * 0.45 && !this.coop);
    s.wish = Math.hypot(...w) < 0.03 ? t.slice() : w;
  }
}
const W0l = (g, s) => g.W.low[s.face]; // Schnecke ist im Überflutungsgebiet
const W0 = (g, s) => { const i = g.W.padOf[s.face]; return i >= 0 && g.accepts(g.W.goals[i], s.team) > 0 ? i : -1; };
const W1 = (g, type) => g.W.goals.every(o => o.type !== type || o.done);

const api = { S, SS, ROUND, noise3, Game, RULES, ROLES, TEAMS, MIX, PHASES, NT, ALL, WARN, EBB, FLOOD, LAND, SHORE, TOWN, BOMB, DIRS, TANG, N, H, MID, K, buildWorld, finishWorld, rng };
if (typeof module !== 'undefined' && module.exports) module.exports = api; root.Sim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
