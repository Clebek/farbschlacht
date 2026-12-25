// Farbschlacht: Spielregeln ohne Grafik. Läuft im Browser und in Node (für Testspiele).
(function (root) {
'use strict';

// ---------- Stellschrauben ----------
const RULES = {
  teamSize: 3,          // Schnecken je Team
  tank: 40,             // Grundgröße Farbspeicher
  over: [0, 3, 6, 9],   // Kosten zum Übermalen fremder Farbe je Stärke 1..3 (pro Feldlänge)
  speed: 5,             // Felder pro Sekunde
  enemySpeed: 1,        // Tempo der gegnerischen Teams
  time: 1,              // Faktor für die Dauer der Events
  need: 1,              // Faktor für die Farbmenge der Ziele
};
const TEAMS = [
  { name: 'Rot', key: 'rot' }, { name: 'Gelb', key: 'gelb' }, { name: 'Blau', key: 'blau' },
];
const MIX = { '01': 'Orange', '12': 'Grün', '02': 'Violett' };
const ROLES = {
  tank:   { name: 'Tankschnecke', cap: 1.5, speed: 0.82, size: 1.22, info: 'Viel Farbe, aber langsam' },
  scout:  { name: 'Späherin', cap: 1, speed: 1.45, size: 0.86, info: 'Schnell, aber kleiner Speicher' },
  mason:  { name: 'Verstärkerin', cap: 1.15, speed: 0.97, size: 1.0, info: 'Verstärkt Wege doppelt so schnell' },
  all:    { name: 'Allrounderin', cap: 1.15, speed: 1.05, size: 1.0, info: 'Von allem etwas' },
};
const NAMES = [['Rubina', 'Kirsa', 'Mohna', 'Paprika'], ['Zitra', 'Sola', 'Honia', 'Currya'], ['Azura', 'Marina', 'Indiga', 'Kobalta']];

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
const N = 66, H = 18, MID = 32.5, K = 1.22; // K: Größe der Insel gegenüber der ersten Karte
const LANE = 3; // so breit ist jede Gasse mindestens
const DIRS = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const TANG = [[2,3,4,5],[2,3,4,5],[0,1,4,5],[0,1,4,5],[0,1,2,3],[0,1,2,3]];
const BASE_ANG = [90, 210, 330].map(a => a * Math.PI / 180);

function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const polar = (a, r) => [Math.round(MID + Math.cos(a) * r), Math.round(MID + Math.sin(a) * r)];

function buildWorld(seed) {
  const rand = rng(seed);
  const vox = new Uint8Array(N * N * H), rel = new Int8Array(N * N * H).fill(-1);
  const id = (x, y, z) => x + N * (z + N * y);
  const solid = (x, y, z) => x >= 0 && z >= 0 && y >= 0 && x < N && z < N && y < H && vox[id(x, y, z)] > 0;
  const hgt = new Int8Array(N * N), used = new Uint8Array(N * N);
  // Hügel mit Terrassen, in Richtung der Basen als Treppe
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const dx = x - MID, dz = z - MID, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    let h = r < 6 * K ? 6 : r < 11 * K ? 4 : r < 16.5 * K ? 2 : r < 24 * K + 0.7 * Math.sin(a * 6) ? 1 : 0;
    for (const b of BASE_ANG) {
      const off = Math.abs(Math.sin(a - b) * r);
      if (Math.cos(a - b) > 0 && off < 2.6 && r > 5 * K && r < 17 * K) h = Math.max(1, Math.min(6, Math.round(6 - (r / K - 5.5) / 2.1)));
    }
    hgt[x + z * N] = h;
  }
  const reserve = (cx, cz, m) => { for (let z = cz - m; z <= cz + m; z++) for (let x = cx - m; x <= cx + m; x++) if (x >= 0 && z >= 0 && x < N && z < N) used[x + z * N] = 1; };
  const flat = (cx, cz, m, h) => { for (let z = cz - m; z <= cz + m; z++) for (let x = cx - m; x <= cx + m; x++) hgt[x + z * N] = h; };
  const goals = [], bases = [];
  const addGoal = (type, x, y, z, extra) => goals.push(Object.assign({ id: goals.length, type, x, y, z, amt: [0, 0, 0], owner: -1, done: false }, extra));
  BASE_ANG.forEach((a, t) => { const [x, z] = polar(a, 20 * K); flat(x, z, 2, 1); reserve(x, z, 2); bases.push({ team: t, x, y: 1, z }); });
  // Leuchtturm genau in der Mitte des Hügels: von allen gleich weit weg
  const C = Math.floor(MID); flat(C, C, 3, 6); reserve(C, C, 2); addGoal('light', C, 6, C, { name: 'Leuchtturm' });
  [[0, 1], [1, 2], [0, 2]].forEach(([p, q]) => {
    const a = p === 0 && q === 2 ? 30 * Math.PI / 180 : (BASE_ANG[p] + BASE_ANG[q]) / 2;
    let [x, z] = polar(a, 13.5 * K); flat(x, z, 2, 2); reserve(x, z, 2);
    addGoal('amph', x, 2, z, { name: 'Amphore ' + MIX['' + p + q], pair: [p, q] });
    [x, z] = polar(a, 24 * K + 2.3); addGoal('boat', x, 0, z, { name: 'Boot', ang: a });
    const [bx, bz] = polar(a, 24 * K - 1.4); reserve(bx, bz, 1);
  });
  // Rund um Kuppeln und Windmühlen bleibt eine ebene Gasse frei
  const top = (x0, z0, w, d) => { let m = 0, lo = 99; for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) { const h = hgt[x + z * N]; m = Math.max(m, h); lo = Math.min(lo, h); } return [m, lo]; };
  const LAND = [['Kuppel', 'dome', 0.62, 19.5], ['Windmühle', 'mill', -0.62, 9.4]].flatMap(([name, type, da, r]) => BASE_ANG.map(b => { const [x, z] = polar(b + da, r * K); return { name, type, x, z, m: hgt[x + z * N] }; }));
  for (const { x, z, m } of LAND) for (let j = z - 2 - LANE; j <= z + 2 + LANE; j++) for (let i = x - 2 - LANE; i <= x + 2 + LANE; i++) if (hgt[i + j * N] && !used[i + j * N]) hgt[i + j * N] = m;
  // Schmale Gräben im Gelände auffüllen, damit es nicht runter und sofort wieder hoch geht
  const wall = (x, z, dx, dz, h, m) => { for (let k = 1; k <= m; k++) { const X = x + dx * k, Z = z + dz * k; if (X >= 0 && Z >= 0 && X < N && Z < N && hgt[X + Z * N] > h) return k; } return 99; };
  const tight = (x, z) => { const h = hgt[x + z * N]; return h > 0 && [[1, 0], [0, 1]].some(([a, b]) => wall(x, z, a, b, h, LANE) + wall(x, z, -a, -b, h, LANE) - 1 < LANE); };
  for (let n = 0; n < 4; n++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (!used[x + z * N] && tight(x, z)) hgt[x + z * N]++;
  const boxes = [];
  const box = (x0, z0, w, d, y0, h, kind) => {
    for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) {
      for (let y = 0; y < y0 + h; y++) { const i = id(x, y, z); if (y < hgt[x + z * N] || vox[i]) continue; vox[i] = 2; if (y >= y0) rel[i] = y - y0; }
      used[x + z * N] = 1;
    }
    boxes.push({ x0, z0, x1: x0 + w, z1: z0 + d, top: y0 + h, kind });
  };
  // Kuppeln und Windmühlen: dauerhafte Ziele
  for (const { name, type, x, z, m } of LAND) { const h = type === 'dome' ? 3 : 1; box(x - 2, z - 2, 5, 5, m, h, 'goal'); addGoal(type, x, m + h, z, { name, perm: true }); }
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) for (let y = 0; y < hgt[x + z * N]; y++) vox[id(x, y, z)] = 1;
  // Steht das Haus zu dicht vor einer Geländestufe?
  const cramped = (x0, z0, w, d) => {
    const side = (x, z, dx, dz) => { const h = hgt[x + dx + (z + dz) * N], k = wall(x + dx, z + dz, dx, dz, h, LANE); return k < LANE; };
    for (let x = x0; x < x0 + w; x++) if (side(x, z0, 0, -1) || side(x, z0 + d - 1, 0, 1)) return true;
    for (let z = z0; z < z0 + d; z++) if (side(x0, z, -1, 0) || side(x0 + w - 1, z, 1, 0)) return true;
    return false;
  };
  // Häuser
  // Aus vielen Plätzen den nehmen, der am besten an die Nachbarn anschließt: gleichmäßige Gassen statt großer Lücken
  const site = () => {
    let best = null, bs = -1;
    for (let i = 0; i < 1500; i++) {
      const w = 3 + (rand() * 3 | 0), d = 3 + (rand() * 3 | 0), a = rand() * 6.283, r = (7 + rand() * 15.5) * K;
      const x0 = Math.round(MID + Math.cos(a) * r - w / 2), z0 = Math.round(MID + Math.sin(a) * r - d / 2);
      let ok = x0 > 1 && z0 > 1 && x0 + w < N - 1 && z0 + d < N - 1, near = 0;
      for (let z = z0 - LANE; ok && z < z0 + d + LANE; z++) for (let x = x0 - LANE; x < x0 + w + LANE; x++) {
        const inside = x >= x0 && x < x0 + w && z >= z0 && z < z0 + d;
        if (used[x + z * N] || (inside && !hgt[x + z * N])) { ok = false; break; }
      }
      if (!ok) continue;
      const [m, lo] = top(x0, z0, w, d); if (m - lo > 2 || cramped(x0, z0, w, d)) continue;
      const g = LANE + 1; for (let x = x0 - g; x < x0 + w + g; x++) near += (used[x + (z0 - g) * N] || 0) + (used[x + (z0 + d + g - 1) * N] || 0);
      for (let z = z0 - g; z < z0 + d + g; z++) near += (used[x0 - g + z * N] || 0) + (used[x0 + w + g - 1 + z * N] || 0);
      const q = near + rand() * 3; if (q > bs) { bs = q; best = [x0, z0, w, d, m]; }
    }
    return best;
  };
  for (let n = 0, p; n < 60 && (p = site()); n++) {
    const [x0, z0, w, d, m] = p;
    const h = 2 + (rand() * 3 | 0);
    box(x0, z0, w, d, m, h, 'house');
    if (rand() < 0.45 && w > 3 && d > 3) box(x0, z0 + (rand() * 2 | 0), w - 2, d - 2, m + h, 2, 'upper');
    // Torbogen: Tunnel durch das Haus, mit begehbarer Decke
    else if (h >= 3 && (w >= 4 || d >= 4)) {
      const alongZ = w >= d;
      for (let y = m; y < m + 2; y++) for (let k = 0; k < (alongZ ? d : w); k++) for (let j = 1; j < (alongZ ? w : d) - 1; j++) {
        const x = alongZ ? x0 + j : x0 + k, z = alongZ ? z0 + k : z0 + j; vox[id(x, y, z)] = 0;
      }
    }
  }
  // Brücken zwischen Dächern
  let bridges = 0;
  for (const A of boxes) for (const B of boxes) {
    if (A === B || bridges > 20) continue;
    for (const ax of [0, 1]) {
      const [a0, a1, b0, b1] = ax ? [A.z1, A.x0, B.z0, B.x0] : [A.x1, A.z0, B.x0, B.z0];
      const len = b0 - a0, s0 = Math.max(a1, b1), s1 = Math.min(ax ? A.x1 : A.z1, ax ? B.x1 : B.z1), y = Math.min(A.top, B.top) - 1;
      if (len < 2 || len > 8 || s1 - s0 < 2) continue;
      let ok = true; const cells = [];
      for (let k = a0; k < b0; k++) for (let j = s0; j < s0 + 2; j++) {
        const x = ax ? j : k, z = ax ? k : j;
        for (let q = y - 2; q <= y + 1; q++) if (q < 0 || solid(x, q, z)) ok = false;
        cells.push([x, z]);
      }
      if (!ok) continue;
      for (const [x, z] of cells) vox[id(x, y, z)] = 3;
      bridges++;
    }
  }
  // ---------- Oberflächen: jede sichtbare Würfelseite ist ein Feld ----------
  const map = new Int32Array(N * N * H * 6).fill(-1), F = [];
  for (let y = 0; y < H; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (solid(x, y, z))
    for (let d = 0; d < 6; d++) {
      const D = DIRS[d]; if (d === 3 && y === 0) continue;
      if (!solid(x + D[0], y + D[1], z + D[2])) { map[id(x, y, z) * 6 + d] = F.length; F.push([x, y, z, d]); }
    }
  const nF = F.length, W = { N, H, vox, rel, solid, F, nF, goals, bases, id };
  W.dir = new Uint8Array(nF); W.c = new Float32Array(nF * 3); W.nb = new Int32Array(nF * 4).fill(-1); W.kind = new Uint8Array(nF * 4);
  W.walk = new Uint8Array(nF).fill(1); W.base = new Int8Array(nF).fill(-1); W.sky = new Uint8Array(nF); W.deco = new Uint8Array(nF);
  const at = (x, y, z, d) => (x < 0 || y < 0 || z < 0 || x >= N || y >= H || z >= N) ? -1 : map[id(x, y, z) * 6 + d];
  W.at = at;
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
    b.faces = [];
    for (let z = b.z - 2; z <= b.z + 2; z++) for (let x = b.x - 2; x <= b.x + 2; x++) { const f = at(x, 0, z, 2); W.base[f] = b.team; b.faces.push(f); if (x === b.x && z === b.z) W.walk[f] = 0; }
    b.spawn = b.faces.filter(f => W.walk[f]);
  }
  for (const g of goals) {
    g.pad = [];
    for (let f = 0; f < nF; f++) if (W.dir[f] === 2) {
      const dx = Math.abs(W.c[f * 3] - g.x), dz = Math.abs(W.c[f * 3 + 2] - g.z);
      if (g.type === 'boat') { if (Math.hypot(dx, dz) < 4.1 && W.c[f * 3 + 1] === 1) g.pad.push(f); }
      else if (W.c[f * 3 + 1] === g.y) { const m = Math.max(dx, dz); if (m <= 1) W.walk[f] = 0; else if (m === 2) g.pad.push(f); }
    }
  }
  W.padOf = new Int8Array(nF).fill(-1); for (const g of goals) for (const f of g.pad) W.padOf[f] = g.id;
  // Laufweite ab Basis (für die Dauer des Rückteleports)
  W.dist = bases.map(b => {
    const d = new Int16Array(nF).fill(-1), q = b.spawn.slice(); q.forEach(f => d[f] = 0);
    for (let i = 0; i < q.length; i++) for (let k = 0; k < 4; k++) { const g = W.nb[q[i] * 4 + k]; if (g >= 0 && d[g] < 0 && W.walk[g] && (W.base[g] < 0 || W.base[g] === b.team)) { d[g] = d[q[i]] + 1; q.push(g); } }
    return d;
  });
  for (let f = 0; f < nF; f++) if (W.dist.every(d => d[f] < 0)) W.walk[f] = 0;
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
    let tu = 0, tv = 0, ru = 0, rv = 0, su = u > 0 ? 1 : -1, sv = v > 0 ? 1 : -1, cu = W.kind[q + (u > 0 ? 0 : 1)], cv = W.kind[q + (v > 0 ? 2 : 3)];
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
  { id: 'build', kind: 'calm', dur: 35, title: 'Erste Wege', text: 'Legt Wege in die Stadt und malt Kuppeln und Windmühlen an.' },
  { id: 'mix', kind: 'coop', dur: 70, title: 'Farben mischen', text: 'Jede Amphore braucht zwei Teams. Versperrt euch nicht gegenseitig die Wege!' },
  { id: 'flip', kind: 'comp', dur: 50, title: 'Die Stimmung kippt!', text: 'Jetzt gewinnt an jeder Amphore das Team mit der meisten Farbe.' },
  { id: 'heat', kind: 'heat', dur: 40, title: 'Mittagshitze', text: 'Alle Spuren sind festgebacken, neue Farbe hält nicht. Liefert über eure Wege: Jedes erreichbare Ziel zählt.' },
  { id: 'rain', kind: 'rain', dur: 16, title: 'Regenguss', text: 'Dünne Wege werden abgewaschen. Unter Brücken und Bögen bleibt Farbe trocken.' },
  { id: 'light', kind: 'coop', dur: 65, title: 'Sturmwarnung', text: 'Füllt gemeinsam den Leuchtturm, sonst trifft alle ein schweres Unwetter.' },
  { id: 'storm', kind: 'rain', dur: 16, title: 'Unwetter', text: 'Der Leuchtturm blieb dunkel. Selbst starke Wege leiden.' },
  { id: 'boats', kind: 'comp', dur: 60, title: 'Schiffe taufen', text: 'Wer ein Boot zuerst füllt, bekommt es.' },
  { id: 'rain2', kind: 'rain', dur: 14, title: 'Noch ein Schauer', text: 'Achtet auf euren Rückweg.' },
  { id: 'final', kind: 'comp', dur: 60, title: 'Letzter Anstrich', text: 'Wer bringt am meisten Farbe zum Leuchtturm?' },
];

class Game {
  constructor(opt = {}) {
    this.R = Object.assign({}, RULES, opt.rules);
    this.W = buildWorld(opt.seed || 7);
    this.rand = rng((opt.seed || 7) * 31 + (opt.run || 0));
    const W = this.W, n = W.nF;
    // Farbe je Messpunkt: Team, Deckung (ab 128 gilt der Punkt als bemalt), Stärke, letzte Verstärkung
    this.own = new Int8Array(n * SS).fill(-1); this.amt = new Uint8Array(n * SS); this.lev = new Uint8Array(n * SS); this.tch = new Uint16Array(n * SS);
    this.area = new Float32Array(n * 3); this.lvl = new Float32Array(n); this.link = new Uint8Array(n * 4); this.thru = new Uint16Array(n * 3); this.lab = new Uint8Array(SS); this.stk = new Uint8Array(SS * 5); this.dirty = new Set(); this.fresh = new Set(); this.bursts = []; this.chg = new Float64Array((n >> 5) + 1).fill(-9); this.net = null; this.quiet = false; this.o6 = [0, 0, 0, 0, 0, 0]; this.bf = new Int32Array(64);
    this.count = [0, 0, 0]; this.score = [0, 0, 0]; this.events = []; this.t = 0; this.over = false;
    this.conn = [0, 1, 2].map(() => new Uint8Array(n)); this.connT = 0;
    this.connE = [0, 1, 2].map(() => new Uint8Array(n * 4)); this.G = new Float32Array(n * 4 + 4); this.prev = new Int32Array(n * 4 + 4); this.seen = new Int32Array(n * 4 + 4); this.stamp = 0;
    this.stats = { stuck: 0, rescue: 0, port: 0, coop: 0, washed: 0, cut: 0 };
    for (const b of W.bases) for (const f of b.faces) for (let i = 0; i < SS; i++) { const q = f * SS + i, x = W.sp[q * 3], z = W.sp[q * 3 + 2], d = Math.hypot(x - b.x, z - b.z) + (noise3(x * 1.7, 0, z * 1.7) - 0.5) * 0.5; this.own[q] = b.team; this.lev[q] = 3; this.amt[q] = Math.max(0, Math.min(255, (2.62 - d) * 1600 + 128)); this.fresh.add(f); this.dirty.add(f); }
    this.relink();
    this.snails = [];
    const order = ['tank', 'scout', 'mason', 'all'];
    for (let t = 0; t < 3; t++) {
      let roles = opt.comp ? opt.comp[t] : order.slice(0, this.R.teamSize); // comp: feste Rollen je Team, für Testspiele
      if (t === opt.team) { roles = [opt.role].concat(order.filter(r => r !== opt.role)).slice(0, this.R.teamSize); }
      roles.forEach((role, i) => this.snails.push(this.makeSnail(t, role, i, t === opt.team && i === 0)));
    }
    this.human = this.snails.find(s => s.human) || null;
    this.pi = -1; this.nextPhase();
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
  get coop() { return !!this.phase && this.phase.kind === 'coop'; }
  addScore(t, v, why, at) { this.score[t] = Math.max(0, this.score[t] + v); this.emit('score', { team: t, v, why, at }); }

  // ---------- Phasen ----------
  need(g) {
    const k = this.R.need * this.R.teamSize / 3;
    return Math.round(k * (g.perm ? (g.owner < 0 ? 28 : 42) : g.type === 'amph' ? 105 : g.type === 'light' ? 175 : 55));
  }
  accepts(g, t) {
    const p = this.phase; if (!p || this.over) return 0;
    if (p.id === 'heat') return g.type === 'boat' ? 0 : 999;
    if (g.perm) return g.owner === t ? 0 : this.need(g) - g.amt[t];
    if (g.type === 'amph') { if (p.id === 'mix') return g.pair.includes(t) ? Math.max(0, this.need(g) - g.amt[t]) : 0; return p.id === 'flip' ? 999 : 0; }
    if (g.type === 'light') return p.id === 'light' ? Math.max(0, this.need(g) - g.amt[t]) : p.id === 'final' ? 999 : 0;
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
    if (p.id === 'mix' || p.id === 'flip') for (const g of G) if (g.type === 'amph') { g.amt = [0, 0, 0]; g.done = false; }
    if (p.id === 'light' || p.id === 'final') for (const g of G) if (g.type === 'light') { g.amt = [0, 0, 0]; g.done = false; }
    this.hot = [0, 0, 0]; if (p.kind === 'heat') this.bursts = [];
    if (p.kind === 'rain') this.startRain(p);
    for (const s of this.snails) if (!s.human && s.mode !== 'stuck' && s.mode !== 'port') s.think = this.rand() * 0.8;
    this.emit('phase', { phase: p });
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
      const o = [0, 1, 2].filter(t => g.amt[t] > 0.5).sort((a, b) => g.amt[b] - g.amt[a]);
      o.forEach((t, i) => this.addScore(t, pts[i], g.name, g)); if (o.length) g.owner = o[0]; g.done = true;
    };
    if (p.id === 'mix') {
      const A = G.filter(g => g.type === 'amph'), n = A.filter(g => g.done).length;
      if (n === 3) { [0, 1, 2].forEach(t => this.addScore(t, 30, 'Alle Mischfarben')); this.stats.coop++; }
      this.emit('result', { ok: n === 3, text: n === 3 ? 'Alle drei Mischfarben geschafft: 30 Punkte extra für jedes Team.' : n + ' von 3 Amphoren gefüllt. Der gemeinsame Bonus ist weg.' });
    }
    if (p.id === 'flip') for (const g of G) if (g.type === 'amph') { rank(g, [45, 20, 5]); if (g.owner >= 0) this.burst(g, g.owner, 3, 2); }
    if (p.id === 'light') {
      const g = G[0]; this.lightOk = g.done; if (g.done) this.stats.coop++;
      [0, 1, 2].forEach(t => this.addScore(t, g.done ? 60 : -30, g.done ? 'Leuchtturm' : 'Unwetter'));
      this.emit('result', { ok: g.done, text: g.done ? 'Der Leuchtturm strahlt: 60 Punkte für jedes Team, der Sturm zieht vorbei.' : 'Der Leuchtturm blieb dunkel: Alle verlieren 30 Punkte.' });
    }
    if (p.id === 'final') rank(G[0], [100, 50, 20]);
  }
  finish() {
    this.over = true;
    this.total = this.count.map(Math.round); [0, 1, 2].forEach(t => this.addScore(t, Math.round(this.count[t] / 10), 'Bunte Stadt'));
    for (const g of this.W.goals) if (g.owner >= 0) this.burst(g, g.owner, g.type === 'light' ? 9 : 7, 2);
    this.emit('over', {});
  }

  // ---------- Farbe ----------
  put(q, f, t, a, l) { // einen Messpunkt setzen und Flächen mitzählen
    const i = q - f * SS, w = WGT[i], o = this.own[q];
    if (this.amt[q] >= 128) { this.area[f * 3 + o] -= w; this.count[o] -= w; this.lvl[f] -= w * this.lev[q]; }
    this.own[q] = t; this.amt[q] = a; this.lev[q] = l; if (a >= 128) { this.area[f * 3 + t] += w; this.count[t] += w; this.lvl[f] += w * l; }
    this.fresh.add(f); this.dirty.add(f); this.chg[f >> 5] = this.t; if (this.net && !this.quiet) this.net.add(f);
  }
  near4(f, r, x, y, z) { // Felder rund um einen Punkt
    const W = this.W, b = this.bf; let n = 1; b[0] = f;
    for (let i = 0; i < n && i < 14; i++) for (let k = 0; k < 4; k++) { const g = W.nb[b[i] * 4 + k]; if (g < 0 || n > 60) continue; const c = g * 3, dx = W.c[c] - x, dy = W.c[c + 1] - y, dz = W.c[c + 2] - z; if (dx * dx + dy * dy + dz * dz > (r + 0.72) ** 2) continue; let j = 0; while (j < n && b[j] !== g) j++; if (j === n) b[n++] = g; }
    return n;
  }
  // Pinselabdruck genau unter der Schnecke; gibt die verbrauchte Farbe zurück
  brush(s) {
    if (this.heat) return 0;
    const W = this.W, t = s.team, [u, v] = W.uv(s.face, s.p), o = W.surf(s.face, u, v, this.o6), x = o[0], y = o[1], z = o[2], r = BR * (0.55 + 0.45 * ROLES[s.role].size) * (0.93 + 0.14 * noise3(x * 2.2, y * 2.2, z * 2.2));
    const n = this.near4(s.face, r, x, y, z), sp = W.sp, add = s.role === 'mason' ? 2 : 1, now = this.t * 10 | 0, over = s.cutting; let c = 0, cut = 0;
    for (let i = 0; i < n; i++) {
      const f = this.bf[i]; if (W.base[f] >= 0) continue;
      for (let j = 0, q = f * SS; j < SS; j++, q++) {
        const dx = sp[q * 3] - x, dy = sp[q * 3 + 1] - y, dz = sp[q * 3 + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > (r + 0.08) ** 2) continue;
        const a = Math.max(0, Math.min(255, ((r - Math.sqrt(d2)) / 0.16 + 0.5) * 255)) | 0, ca = this.amt[q], co = this.own[q], w = WGT[j], left = s.tank - c; if (!a) continue;
        if (ca >= 128 && co !== t) {
          if (!over) continue;
          if (a >= 128) { const k = w * INKCOST * this.R.over[this.lev[q]]; if (left < k) continue; c += k; cut += w; this.put(q, f, t, a, 1); this.tch[q] = now; } else this.put(q, f, co, Math.min(ca, 255 - a), this.lev[q]);
        } else if (co !== t || a > ca) {
          if (a >= 128 && !(co === t && ca >= 128)) { const l = s.thick && left > 1 ? 1 + add : 1, k = w * INKCOST * (l > 1 ? 2 : 1); if (left < k) continue; c += k; this.put(q, f, t, a, l); this.tch[q] = now; }
          else if (a > ca) this.put(q, f, t, a, this.lev[q]);
        }
        if (s.thick && this.own[q] === t && this.amt[q] >= 128 && this.lev[q] < 3 && now - this.tch[q] > 15 && s.tank - c > 0.5) { c += w * INKCOST; this.put(q, f, t, this.amt[q], Math.min(3, this.lev[q] + add)); this.tch[q] = now; }
      }
    }
    s.tank = Math.max(0, s.tank - c); if (cut) { this.stats.cut += cut; s.slow = 0.25; } return c;
  }
  // Farbklecks rund um ein fertiges Ziel, breitet sich weich aus; fremde Farbe bleibt
  burst(g, t, r, l) {
    const W = this.W, L = [];
    for (let f = 0; f < W.nF; f++) { if (W.base[f] >= 0) continue; const dx = W.c[f * 3] - g.x, dy = W.c[f * 3 + 1] - g.y, dz = W.c[f * 3 + 2] - g.z; if (dx * dx + dy * dy + dz * dz > (r + 2) ** 2) continue;
      for (let q = f * SS; q < f * SS + SS; q++) { const x = W.sp[q * 3], y = W.sp[q * 3 + 1], z = W.sp[q * 3 + 2], d = Math.hypot(x - g.x, y - g.y, z - g.z) + (noise3(x * 1.1, y * 1.1, z * 1.1) - 0.5) * 2.6 + (noise3(x * 3, y * 3, z * 3) - 0.5) * 0.8; if (d < r + 0.1) L.push([d, q, f]); } }
    L.sort((a, b) => a[0] - b[0]); this.bursts.push({ L, i: 0, t, r, l, k: 0 }); this.emit('burst', { g, team: t, r, l });
  }
  animate(dt) {
    this.quiet = true;
    for (const b of this.bursts) { b.k += dt / 0.9; const R = b.r * (1 - (1 - Math.min(1, b.k)) ** 2); for (; b.i < b.L.length && b.L[b.i][0] <= R + 0.1; b.i++) { const [d, q, f] = b.L[b.i], a = Math.max(0, Math.min(255, (b.r - d) * 1275 + 128)) | 0; if (this.amt[q] < 128 && a > this.amt[q]) this.put(q, f, b.t, a, b.l); } }
    this.bursts = this.bursts.filter(b => b.i < b.L.length && b.k < 1.2); this.quiet = false; this.relink();
  }
  relink() { // welche Teams haben an welcher Feldkante durchgehende Farbe
    for (const f of this.fresh) for (let k = 0; k < 4; k++) { let m = 0; for (const e of EDGE[k]) { const q = f * SS + e; if (this.amt[q] >= 128) m |= 1 << this.own[q]; } this.link[f * 4 + k] = m; }
    for (const f of this.fresh) { const b = f * SS, L = this.lab; L.fill(0); this.thru[f * 3] = this.thru[f * 3 + 1] = this.thru[f * 3 + 2] = 0;
      for (let i = 0; i < SS; i++) if (!L[i] && this.amt[b + i] >= 128) { const m = this.flood(f, i, 1); let x = 0; for (let k = 0; k < 4; k++) if (m >> k & 1) x |= m << (k * 4); this.thru[f * 3 + this.own[b + i]] |= x; } }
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
  open(s, f) { const b = this.W.base[f]; return f >= 0 && this.W.walk[f] && (b < 0 || b === s.team); }
  onOwn(s) { return this.W.base[s.face] === s.team || this.at(s.face, s.p) === s.team; }
  // Geschätzte Farbkosten, um über Kante k ins Feld g zu kommen (für die Wegsuche)
  cost(s, f, k, g) {
    if (this.W.base[g] === s.team || this.link[f * 4 + k] >> s.team & 1) return 0;
    if (this.heat) return 1e6;
    const A = this.area, a = A[g * 3 + s.team], fo = A[g * 3] + A[g * 3 + 1] + A[g * 3 + 2] - a, wh = Math.max(0, 0.9 - a - fo);
    if (fo < 0.1) return wh; return wh + Math.min(0.85, fo) * this.R.over[Math.max(1, Math.min(3, Math.round(this.lvl[g] / (a + fo))))];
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
      s.face = g;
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
  go(s, dist) {
    const n = DIRS[this.W.dir[s.face]], h = s.h, c = [n[1] * h[2] - n[2] * h[1], n[2] * h[0] - n[0] * h[2], n[0] * h[1] - n[1] * h[0]]; let why = '';
    for (const a of [0, 0.5, -0.5, 0.95, -0.95, 1.3, -1.3]) { // sonst an der Farbkante entlanggleiten
      const q = a ? h.map((v, i) => v * Math.cos(a) + c[i] * Math.sin(a)) : h, w = this.test(s, q, dist); if (!a) why = w; if (w) continue;
      s.h = q.slice(); this.move(s, dist * Math.cos(a)); const used = this.brush(s); if (s.track) s.track(dist * Math.cos(a), used); return Math.abs(a) > 1 ? why : '';
    }
    return why;
  }

  // ---------- Schritt ----------
  step(dt) {
    if (this.over) return;
    this.t += dt; this.left -= dt;
    if (this.phase.kind === 'rain') this.rain();
    const nx = PHASES[this.pi + 1];
    if (!this.warned && this.left < 10 && nx && this.phase.kind !== 'rain') { this.warned = true; if (nx.id !== 'storm') this.emit('soon', { phase: nx }); }
    if (this.left <= 0) { this.nextPhase(); if (this.over) return; }
    this.connT -= dt; if (this.connT <= 0) { this.connT = 0.4; this.connect(); }
    for (const s of this.snails) this.stepSnail(s, dt);
    this.animate(dt);
  }
  connect() {
    const W = this.W;
    for (let t = 0; t < 3; t++) {
      const c = this.conn[t], E = this.connE[t], q = []; c.fill(0); E.fill(0); const add = (f, k) => { const e = f * 4 + k; if (!E[e]) { E[e] = 1; c[f] = 1; q.push(e); } };
      for (const f of W.bases[t].faces) for (let k = 0; k < 4; k++) add(f, k);
      for (let i = 0; i < q.length; i++) { const e = q[i], f = e >> 2, k = e & 3, g = W.nb[e], m = this.thru[f * 3 + t] >> (k * 4) & 15; for (let j = 0; j < 4; j++) if (m >> j & 1) add(f, j); if (g >= 0 && W.walk[g] && this.link[e] >> t & 1) add(g, W.rev[e]); }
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
    // Rückteleport: immer langsamer als zu Fuß
    if (s.port > 0) {
      if (s.wish || (s.drive && s.q.length)) { s.port = 0; this.emit('portStop', { s }); }
      else {
        s.port -= dt; s.moving = false;
        if (s.port <= 0) { const b = W.bases[s.team], f = b.spawn[this.rand() * b.spawn.length | 0]; s.face = f; for (let i = 0; i < 3; i++) s.p[i] = W.c[f * 3 + i]; s.h = [1, 0, 0]; s.port = 0; s.path = null; s.mode = 'idle'; s.distress = false; this.stats.port++; this.emit('ported', { s }); }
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
    if (this.heat) { const v = Math.min(s.tank, 18 * dt), h = this.hot; s.tank -= v; s.giving = 1; h[s.team] += v; if (h[s.team] >= 10) { h[s.team] -= 10; this.addScore(s.team, 4, 'Lieferung', g); } return; }
    const v = Math.min(s.tank, 18 * dt, room); s.tank -= v; g.amt[s.team] += v; s.giving = 1;
    const need = this.need(g), full = g.amt[s.team] >= need - 0.01, id = this.phase.id;
    if (g.perm && full) { g.owner = s.team; g.amt = [0, 0, 0]; this.addScore(s.team, 25, g.name, g); this.burst(g, s.team, 4, 2); this.emit('done', { g }); }
    else if (g.type === 'boat' && full) { g.owner = s.team; g.done = true; this.addScore(s.team, 45, 'Boot', g); this.burst(g, s.team, 3, 2); this.emit('done', { g }); if (W1(this, 'boat')) this.left = Math.min(this.left, 3); }
    else if (id === 'mix' && g.type === 'amph' && !g.done && g.pair.every(t => g.amt[t] >= need - 0.01)) { g.done = true; g.pair.forEach(t => this.addScore(t, 40, g.name, g)); this.emit('done', { g }); if (W1(this, 'amph')) this.left = Math.min(this.left, 4); }
    else if (id === 'light' && g.type === 'light' && !g.done && g.amt.every(a => a >= need - 0.01)) { g.done = true; this.emit('done', { g }); this.left = Math.min(this.left, 3); }
  }
  callHelp(s) { if (!s.distress && this.W.base[s.face] !== s.team) { s.distress = true; s.distressT = 0; this.stats.stuck++; this.emit('distress', { s }); } }
  portTime(s) { return 6 + 1.6 * Math.max(0, this.W.dist[s.team][s.face]) / (this.R.speed * s.spd); }
  startPort(s) { if (s.port > 0 || this.W.base[s.face] === s.team) return; s.port = s.portDur = this.portTime(s); s.wish = null; this.emit('port', { s }); }

  // ---------- Computergegner und Mitspieler ----------
  // Günstigster Weg über alle Flächen; lam = wie teuer Farbe gegenüber Zeit ist
  plan(s, target, lam) {
    const W = this.W, G = this.G, prev = this.prev, seen = this.seen, st = ++this.stamp, hf = [], hc = [], t = s.team, m0 = this.patch(s), S0 = W.nF * 4;
    const push = (f, c) => { let i = hf.length; hf.push(f); hc.push(c); while (i) { const q = i - 1 >> 1; if (hc[q] <= c) break; hf[i] = hf[q]; hc[i] = hc[q]; i = q; } hf[i] = f; hc[i] = c; };
    const pop = () => { const f = hf[0], c = hc[0], lf = hf.pop(), lc = hc.pop(), n = hf.length; if (n) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && hc[j + 1] < hc[j]) j++; if (hc[j] >= lc) break; hf[i] = hf[j]; hc[i] = hc[j]; i = j; } hf[i] = lf; hc[i] = lc; } return [f, c]; };
    G[S0] = 0; seen[S0] = st; prev[S0] = -1; push(S0, 0); let end = -1; const face = e => e === S0 ? s.face : e >> 2;
    // Kosten von Zustand e über Kante k: gratis, wenn der eigene Fleck beide Kanten verbindet
    const step = (e, k) => { const f = face(e), g = W.nb[f * 4 + k]; let c = this.cost(s, f, k, g); const ok = W.base[f] === t || (e === S0 ? m0 >> k & 1 : this.thru[f * 3 + t] >> ((e & 3) * 4 + k) & 1);
      if (!ok) { const a = this.area[f * 3 + t], fo = this.area[f * 3] + this.area[f * 3 + 1] + this.area[f * 3 + 2] - a, link = this.link[f * 4 + k] >> t & 1; if (link || a > 0.05) c += this.heat ? 1e6 : fo > 0.08 ? 0.5 * this.R.over[Math.max(1, Math.min(3, Math.round(this.lvl[f] / (a + fo))))] : 0.35; } return c; };
    while (hf.length) {
      const [e, c] = pop(); if (c > G[e] + 1e-4) continue; const f = face(e);
      if (typeof target === 'number' ? f === target : target(f)) { end = e; break; }
      for (let k = 0; k < 4; k++) {
        if (e !== S0 && k === (e & 3)) continue; const g = W.nb[f * 4 + k]; if (g < 0 || !W.walk[g] || (W.base[g] >= 0 && W.base[g] !== t)) continue;
        const pc = step(e, k); if (pc > 1e5) continue; const turn = e !== S0 && W.kind[f * 4 + k] === 0 && k !== (e & 3 ^ 1), nc = c + (turn ? 0.74 : 1) * (pc ? 1 : 0.8) + pc * lam, h = g * 4 + W.rev[f * 4 + k];
        if (seen[h] !== st || nc < G[h] - 1e-4) { seen[h] = st; G[h] = nc; prev[h] = e; push(h, nc); }
      }
    }
    if (end < 0) return null;
    const path = []; let paint = 0; for (let e = end; e >= 0; e = prev[e]) { path.push(face(e)); const p = prev[e]; if (p >= 0) { const k = W.rev[e]; paint += step(p, k) * 1.1; } }
    path.reverse(); path.paint = paint; return path;
  }
  setPath(s, path, mode) { s.path = path; s.pi = 0; s.mode = mode; }
  goHome(s) {
    if (this.heat && !s.lk) { this.setPath(s, null, 'wait'); return; }
    s.goal = null; s.thick = false;
    const p = this.plan(s, f => this.W.base[f] === s.team, 3);
    if (p && p.paint <= s.tank + 0.8 && !(s.homeFail > 2)) { const end = this.W.bases[s.team].spawn; this.setPath(s, p, 'home'); s.homeSpot = end[this.rand() * end.length | 0]; }
    else { this.setPath(s, null, 'stuck'); if (!(this.t - s.lastStuck < 9)) s.wait = 0; s.homeFail = 0; this.callHelp(s); }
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
    // 2. Auftanken
    if (s.tank < s.cap * 0.3 || (W.base[s.face] === s.team && s.tank < s.cap - 0.5)) { if (W.base[s.face] === s.team) { s.path = null; s.mode = 'idle'; return; } return this.goHome(s); }
    // 3. Gegnerischen Weg kappen
    if (this.phase.kind === 'comp' && s.role === 'scout' && this.rand() < 0.3) {
      const e = [0, 1, 2].filter(t => t !== s.team).sort((a, b) => this.score[b] - this.score[a])[0]; let best = -1, bd = 1e9;
      for (let i = 0; i < 300; i++) { const f = this.rand() * W.nF | 0; if (this.area[f * 3 + e] < 0.5 || W.base[f] >= 0 || this.lvl[f] > 2.2 || !this.conn[e][f]) continue; const d = Math.hypot(W.c[f * 3] - s.p[0], W.c[f * 3 + 2] - s.p[2]) + Math.abs(W.dist[e][f] - 8); if (d < bd) { bd = d; best = f; } }
      if (best >= 0) { const p = this.plan(s, best, 0.6); if (p && p.paint < s.tank - 5) { s.thick = false; s.goal = null; s.cutN = 1; return this.setPath(s, p, 'cut'); } }
    }
    // 4. Farbe zu einem Ziel bringen
    let best = null, bu = 0;
    for (const g of W.goals) {
      const room = this.accepts(g, s.team); if (room <= 0.5 || (this.heat && !g.pad.some(f => this.conn[s.team][f] && this.area[f * 3 + s.team] > 0.2))) continue;
      const w = g.perm ? (g.owner < 0 ? 1 : 0.55) : this.coop ? 4 : 3.2, d = Math.hypot(g.x - s.p[0], (g.y - s.p[1]) * 1.5, g.z - s.p[2]);
      const coming = mates.filter(m => m.goal === g).reduce((a, m) => a + m.tank, 0);
      const u = w * (0.75 + 0.5 * this.rand()) / (d + 9) / (1 + 0.5 * mates.filter(m => m.goal === g).length) * (coming > room ? 0.25 : 1);
      if (u > bu) { bu = u; best = g; }
    }
    if (!best) { s.wish = null; if (W.base[s.face] !== s.team) return this.goHome(s); s.mode = 'idle'; return; }
    const pads = best.pad.filter(f => !this.heat || (this.conn[s.team][f] && this.area[f * 3 + s.team] > 0.2)).map(f => [f, Math.hypot(W.c[f * 3] - s.p[0], W.c[f * 3 + 2] - s.p[2])]).sort((a, b) => a[1] - b[1]).slice(0, 5), pad = pads[this.rand() * pads.length | 0][0];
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
        s.think = 1; const p = this.plan(s, f => W.base[f] === s.team, 3);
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
const W0 = (g, s) => { const i = g.W.padOf[s.face]; return i >= 0 && g.accepts(g.W.goals[i], s.team) > 0 ? i : -1; };
const W1 = (g, type) => g.W.goals.every(o => o.type !== type || o.done);

const api = { S, SS, ROUND, noise3, Game, RULES, ROLES, TEAMS, MIX, PHASES, DIRS, TANG, N, H, MID, K, buildWorld };
if (typeof module !== 'undefined' && module.exports) module.exports = api; root.Sim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
