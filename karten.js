// Farbschlacht: die Karten zur Auswahl. Ohne Grafik, wird vor sim.js geladen.
// "insel" wird in sim.js gebaut, alle anderen hier. godot/sim/Maps.cs baut genau dieselben Würfel: immer beide ändern.
//
// Alle Maße zählen von der Mitte aus. Jede Karte sieht aus Sicht jedes Teams gleich aus: Was hier steht, wird
// dreimal um die Mitte gedreht. y zählt ab dem Meeresboden, bei Flut ist alles unter 5,2 überspült.
(function (root) {
'use strict';
// tint: Farbe des Steins, tide: Text der Flutwarnung, tip: Hinweis zu Beginn
const LIST = [
  { id: 'insel', name: 'Inselstadt', info: 'Gassen, Hügel, Grotten und Brücken', tint: [1, 1, 1],
    tip: 'Kriech einen Turm hoch: Über die Brücken kommst du auf den Hügel und den anderen aus dem Weg.', tide: 'Strand, Grotten und Tunnel laufen voll. Wer unten bleibt, wird ins Meer gespült!' },
  { id: 'atoll', name: 'Inselkette', info: 'Neun Inseln: Jede Flut verschluckt die Sandbänke, nur die Brücken bleiben', tint: [1, 0.985, 0.95],
    tip: 'Die Sandbank führt direkt zur Mittelinsel. Bei Flut verschwindet sie samt Farbe, dann bleiben nur die Brücken.', tide: 'Alle Sandbänke gehen unter, und die Wege darauf sind weg. Rauf auf eine Insel!' },
  { id: 'schlucht', name: 'Schlucht', info: 'Drei Stockwerke: Flussbett, Höhlen und Felsbögen', tint: [1, 0.90, 0.79],
    tip: 'Durch die Höhlen im Fels geht es zu den Nachbarn, und kein Regen wäscht dort eure Wege weg. Oben warten die Kuppeln.', tide: 'Der Fluss kommt zurück und füllt die Schlucht. Kriech die Felswand hoch!' },
  { id: 'gaerten', name: 'Himmelsgärten', info: 'Schwebende Terrassen, auch kopfüber begehbar und dort regensicher', tint: [0.93, 0.985, 0.925],
    tip: 'Kriech über den Rand auf die Unterseite: Kopfüber kommst du an den anderen vorbei, und Regen erreicht dich dort nicht.', tide: 'Die Sandwege unter den Gärten laufen voll. Kriech an einer Säule nach oben!' },
];
const own = id => LIST.some(k => k.id === id);

// Baukasten für eine Karte. Kästen reichen von x0 bis x1 und z0 bis z1 einschließlich und von Höhe y0 bis y1.
function build(id, { N, H, MID, MIX, BOMBS, turn }) {
  const vox = new Uint8Array(N * N * H), rel = new Int8Array(N * N * H).fill(-1), goals = [], bases = [];
  const set = (x, y, z, v, r) => { const i = x + MID + N * (z + MID + N * y); if (!v) vox[i] = 0; else if (!vox[i]) { vox[i] = v; if (v === HOUSE) rel[i] = r; } };
  const GROUND = 1, HOUSE = 2, BRIDGE = 3, AIR = 0;
  // Alle Säulen, für die fn(a, b, x, z) gilt; a und b sind der größere und der kleinere Abstand von der Mitte je Achse
  const where = (v, y0, y1, fn) => { for (let z = -MID; z <= MID; z++) for (let x = -MID; x <= MID; x++) { const p = Math.abs(x), q = Math.abs(z); if (fn(Math.max(p, q), Math.min(p, q))) for (let y = y0; y < y1; y++) set(x, y, z, v, y - y0); } };
  const box = (v, x0, x1, z0, z1, y0, y1) => { for (let k = 0; k < 4; k++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const [X, Z] = turn(k, x, z); for (let y = y0; y < y1; y++) set(X, y, Z, v, y - y0); } };
  const both = (v, x0, x1, z0, z1, y0, y1) => { box(v, x0, x1, z0, z1, y0, y1); box(v, x0, x1, -z1, -z0, y0, y1); }; // dazu das Spiegelbild
  const add = (type, x, y, z, extra) => goals.push(Object.assign({ id: goals.length, type, x: x + MID, y, z: z + MID, amt: [0, 0, 0, 0], owner: -1, done: false, stage: 0 }, extra));
  // Plätze für Basen und Ziele, je Karte [x, z, Höhe]. near: Kuppeln neben den Nachbarn, far: vor dem Team gegenüber
  const places = p => {
    for (let k = 0; k < 4; k++) { const [x, z] = turn(k, p.base[0], 0); bases.push({ team: k, x: x + MID, y: p.base[1], z: z + MID }); }
    add('light', 0, p.light, 0, { name: 'Leuchtturm' });
    for (let k = 0; k < 4; k++) { const [x, z] = turn(k + 2, p.amph[0], p.amph[1]), q = (k + 1) % 4; add('amph', x, p.amph[2], z, { name: 'Amphore ' + MIX['' + k + q], pair: [k, q] }); }
    for (let k = 0; k < 4; k++) { const [x, z] = turn(k, p.boat[0], p.boat[1]); add('boat', x, 0, z, { name: 'Boot', ang: Math.atan2(z, x) }); }
    for (let t = 0; t < 4; t++) for (const [b, x, z, y, name] of [[t + 3, p.near[0], p.near[1], p.near[2], 'Kuppel'], [t + 1, p.near[0], -p.near[1], p.near[2], 'Kuppel'], [t + 2, p.far[0], 0, p.far[1], 'Große Kuppel']]) { const [X, Z] = turn(b % 4, x, z); add('dome', X, y, Z, { name, perm: true, team: t, far: b === t + 2 }); }
    for (let k = 0; k < 4; k++) { const [x, z] = turn(k, p.mill[0], p.mill[1]); add('mill', x, p.mill[2], z, { name: 'Windmühle', perm: true }); }
    for (let k = 0; k < 4; k++) { const [x, z] = turn(k, p.shell[0], p.shell[1]); add('shell', x, 1, z, { name: 'Perlmuschel', perm: true }); }
    add('spring', 0, p.spring, 0, { name: 'Alte Quelle', perm: true });
    for (let i = 0; i < BOMBS; i++) add('bomb', 0, 0, 0, { name: 'Farbbombe', face: -1 });
  };
  const diag = (w, lo, hi) => (a, b) => a - b <= w && a + b >= lo && a + b <= hi; // schräger Streifen von der Mitte zur Ecke

  if (id === 'atoll') {
    const home = (a, b, m) => Math.abs(2 * a - 55) + 2 * b <= m, ring = (a, b, m, s) => { const u = Math.abs(a - 21), w = Math.abs(b - 21); return u <= m && w <= m && u + w <= s; };
    // Strände und Sandbänke
    where(GROUND, 0, 1, (a, b) => a * a + b * b <= 265 || (a >= 19 && a <= 36 && b <= 11 && home(a, b, 36)) || ring(a, b, 7, 11));
    where(GROUND, 0, 1, (a, b) => (a >= 15 && a <= 20 && b <= 1) || (a <= 16 && b >= 12));
    // Inseln: Mitte mit Gipfel, vier Heimatinseln, vier Mühleninseln
    where(GROUND, 1, 8, (a, b) => a * a + b * b <= 200); where(GROUND, 8, 13, a => a <= 4);
    where(GROUND, 1, 6, (a, b) => a >= 20 && a <= 35 && b <= 10 && home(a, b, 30)); where(GROUND, 1, 8, (a, b) => ring(a, b, 5, 8));
    where(AIR, 1, 5, (a, b) => b <= 1 && a <= 17 || a <= 4); // Tunnel von Strand zu Strand
    where(AIR, 8, 12, a => a <= 3); where(AIR, 8, 11, (a, b) => a === 4 && b <= 1); // Halle im Gipfel
    both(HOUSE, 23, 27, 5, 9, 6, 9); box(HOUSE, 7, 11, -2, 2, 8, 11); box(HOUSE, 19, 23, 19, 23, 8, 14); // Sockel der Kuppeln, Mühlentürme
    both(HOUSE, 31, 33, 6, 8, 6, 10); both(AIR, 31, 33, 7, 7, 6, 8);
    both(BRIDGE, 20, 22, 7, 16, 5, 6); where(BRIDGE, 7, 8, diag(2, 18, 36)); // außen herum und hinüber zur Mitte
    places({ base: [31, 6], light: 13, amph: [8, 8, 8], boat: [28, 28], near: [25, 7, 9], far: [9, 11], mill: [21, 21, 14], shell: [14, 14], spring: 8 });
  } else if (id === 'schlucht') {
    const land = (a, b) => a <= 34 && a + b <= 56, mesa = (a, b) => land(a, b) && a >= 15 && b >= 7 && a - b >= 4;
    where(GROUND, 0, 1, (a, b) => a <= 36 && a + b <= 59); // Flussbett und Strand
    both(HOUSE, 28, 33, 7, 7, 6, 12); // Felswohnungen über der Basis
    where(GROUND, 1, 6, (a, b) => land(a, b) && a >= 15 && b <= 6); where(GROUND, 1, 12, mesa);
    where(GROUND, 1, 12, a => a <= 9); where(GROUND, 12, 16, a => a <= 4);
    where(GROUND, 1, 12, (a, b) => b >= 15 && a <= 19); where(GROUND, 1, 15, (a, b) => b >= 24 && a <= 28); // Felsnadeln verbinden die Hälften
    // Unten: Fluss durch die Nadeln und die Mitte. Darüber: Höhlen mit Halle
    where(AIR, 1, 5, (a, b) => b >= 15 && a - b <= 1); where(AIR, 1, 4, (a, b) => b <= 1 && a <= 9);
    where(AIR, 6, 10, (a, b) => b <= 1 && a <= 9); where(AIR, 6, 10, a => a <= 5);
    both(AIR, 21, 23, 7, 20, 6, 9);
    where(BRIDGE, 5, 6, (a, b) => (a >= 10 && a <= 14 && b <= 1) || (b >= 20 && a <= 23)); // Stege auf Höhe der Höhlen
    where(BRIDGE, 10, 12, (a, b) => b >= 10 && a <= 14 && a - b <= 2); // Felsbogen über der Schlucht
    box(HOUSE, 18, 22, -2, 2, 6, 9); both(HOUSE, 23, 27, 11, 15, 12, 14); // Sockel der Kuppeln
    both(HOUSE, 30, 32, 9, 11, 12, 15); both(HOUSE, 17, 19, 8, 10, 12, 16); both(HOUSE, 31, 33, 17, 19, 12, 17); both(AIR, 31, 33, 18, 18, 12, 14);
    places({ base: [29, 6], light: 16, amph: [7, 7, 12], boat: [31, 31], near: [25, 13, 14], far: [20, 9], mill: [26, 26, 15], shell: [12, 12], spring: 6 });
  } else {
    const home = (a, b) => a >= 20 && a <= 35 && b <= 10 && Math.abs(2 * a - 55) + 2 * b <= 30, plot = (a, b) => { const u = Math.abs(a - 20), w = Math.abs(b - 20); return u <= 5 && w <= 5 && u + w <= 8; };
    // Sandwege unter den Gärten
    where(GROUND, 0, 1, (a, b) => a <= 8 || (a >= 23 && a <= 31 && b <= 4) || plot(a, b) || (b >= 10 && a <= 14) || (b >= 8 && a - b <= 2 && a <= 16) || (b <= 1 && a <= 23));
    // Säulen
    box(GROUND, 25, 29, -2, 2, 1, 6); box(GROUND, 18, 22, 18, 22, 1, 13); box(GROUND, 4, 6, 4, 6, 1, 13);
    // Terrassen: Basen und untere Mitte, darüber Mühlengärten und obere Mitte, ganz oben die Krone
    where(GROUND, 6, 8, (a, b) => home(a, b) || (a <= 13 && a + b <= 20)); where(GROUND, 13, 15, (a, b) => plot(a, b) || a <= 9);
    box(HOUSE, 3, 4, -1, 1, 15, 18); where(GROUND, 18, 20, a => a <= 4);
    box(HOUSE, 21, 23, -1, 1, 8, 20); both(HOUSE, 23, 27, 6, 10, 8, 10); box(HOUSE, 9, 13, -2, 2, 8, 10); box(HOUSE, 18, 22, 18, 22, 15, 17); both(HOUSE, 31, 33, 5, 7, 8, 11);
    // Stege: zur unteren Mitte, zu den Säulen der Mühlengärten, von dort zur oberen Mitte und vom Turm zur Krone
    box(BRIDGE, 14, 20, -1, 1, 7, 8); both(BRIDGE, 19, 21, 6, 17, 7, 8); where(BRIDGE, 14, 15, diag(2, 18, 34)); box(BRIDGE, 5, 20, -1, 1, 19, 20);
    places({ base: [30, 8], light: 20, amph: [7, 7, 15], boat: [28, 20], near: [25, 8, 10], far: [11, 10], mill: [20, 20, 17], shell: [12, 12], spring: 8 });
  }
  return { vox, rel, goals, bases };
}

const api = { LIST, own, build, get: id => LIST.find(k => k.id === id) || LIST[0] };
if (typeof module !== 'undefined' && module.exports) module.exports = api; root.Karten = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
