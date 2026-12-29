// Farbschlacht: Bild der Hauptkampagne. Alles, was es nur dort gibt: Wasserstrahlen, Schalter, Käfige, Tropfen, Räder, der Graue. Dazu Hüte und Schneckenhäuser.
(function () {
'use strict';
const T = THREE, V = (x, y, z) => new T.Vector3(x, y, z), UP = V(0, 1, 0), MOVES = 2;

class QuelleBild {
  constructor(view, scene, G) { this.v = view; this.G = G; this.s = scene; this.jets = G.jets.map(j => this.jet(j)); this.plates = G.plates.map(p => this.plate(p)); this.drops = G.drops.map(p => this.drop(p)); this.cages = G.crew.filter(s => !s.free).map(s => this.cage(s)); G.W.bodies.forEach((b, i) => { if (i === G.L.grey) this.grey(b, i); else if (b.B.spin) this.hub(b, i); else this.rail(b); }); }
  on(face) { const G = this.G, o = new T.Group(), c = G.W.c, n = Sim.DIRS[G.W.dir[face]]; o.position.set(c[face * 3], c[face * 3 + 1], c[face * 3 + 2]); o.quaternion.setFromUnitVectors(UP, V(...n)); (this.v.rides[G.W.bodyOf[face]] || this.s).add(o); return o; }
  jet(j) {
    const v = this.v, w = j.hi.map((h, i) => h - j.lo[i]), c = j.hi.map((h, i) => (h + j.lo[i]) / 2), o = new T.Group(), long = w[2] > w[0], len = Math.max(w[0], w[2]) + 0.6; o.position.set(c[0], j.hi[1], c[2]); this.s.add(o);
    const pipe = v.add(o, new T.CylinderGeometry(0.34, 0.34, len, 16), v.toon('#c98b3c'), 0, 0.3, 0); if (long) pipe.rotation.x = Math.PI / 2; else pipe.rotation.z = Math.PI / 2; for (const k of [-1, 1]) { const e = v.add(o, new T.SphereGeometry(0.44, 14, 10), v.toon('#8d5a1f'), long ? 0 : k * len / 2, 0.3, long ? k * len / 2 : 0); e.castShadow = true; }
    for (let i = -2; i <= 2; i++) v.add(o, new T.CylinderGeometry(0.16, 0.22, 0.3, 10), v.toon('#8d5a1f'), long ? 0 : i * len / 5.5, -0.05, long ? i * len / 5.5 : 0, 0.02); v.fuse(o); v.shade(o, MOVES);
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { t: { value: 0 }, k: { value: 0 }, a: { value: 1 }, y0: { value: j.lo[1] }, y1: { value: j.hi[1] } }, vertexShader: 'varying vec3 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 p;uniform float t,k,a,y0,y1;float h(vec2 q){return fract(sin(dot(q,vec2(41.3,289.1)))*4375.5);}float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){float y=(y1-p.y)/(y1-y0);if(y>k*1.02)discard;float s=n(vec2((p.x+p.z)*5.,p.y*1.1+t*11.)),f=smoothstep(.55,.8,s);vec3 c=mix(vec3(.25,.66,.95),vec3(1.),f);gl_FragColor=vec4(c,(.5+.4*f)*a);}` });
    const b = new T.Mesh(new T.BoxGeometry(...w), m); b.position.set(...c); this.s.add(b); return { j, m, b, c, w, k: 0 };
  }
  plate(p) { const v = this.v, o = this.on(p.face), b = new T.Group(); o.add(b); v.add(o, new T.CylinderGeometry(1, 1.08, 0.1, 28), v.toon('#8d9bb8'), 0, 0.05); v.add(b, new T.CylinderGeometry(0.78, 0.82, 0.22, 28), v.toon('#ffc414', {}), 0, 0.16); v.fuse(o, [b]); v.shade(o, MOVES); return { p, b }; }
  drop(p) { const v = this.v, o = this.on(p.face), b = new T.Group(), m = v.toon('#39b6ff'); o.add(b); v.add(b, new T.SphereGeometry(0.3, 18, 14), m, 0, 0.55); v.add(b, new T.ConeGeometry(0.235, 0.46, 18), m, 0, 0.9); v.add(b, new T.SphereGeometry(0.07, 8, 6), v.toon('#ffffff'), 0.14, 0.66, 0.22, 0); v.fuse(o, [b]); v.shade(o, MOVES); return { p, b, s: 1 }; }
  cage(s) { const v = this.v, o = this.on(s.face), m = v.toon('#5b6785'); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; v.add(o, new T.CylinderGeometry(0.045, 0.045, 1.3, 6), m, Math.cos(a) * 0.95, 0.65, Math.sin(a) * 0.95, 0.02); } for (const y of [0.08, 1.3]) v.add(o, new T.TorusGeometry(0.95, 0.07, 8, 28), m, 0, y, 0, 0.02).rotation.x = Math.PI / 2; v.add(o, new T.SphereGeometry(0.95, 20, 8, 0, 6.2832, 0, 0.55), m, 0, 0.5); v.fuse(o); v.shade(o, MOVES); return { s, o, k: 1 }; }
  hub(b, i) { const v = this.v, o = new T.Group(); o.position.set(...b.piv.map((p, k) => p + b.park[k])); v.rides[i].add(o); for (const k of [-1, 1]) { const d = v.add(o, new T.CylinderGeometry(0.95, 0.95, 0.22, 26), v.toon('#c98b3c'), 0, 0, k * 1.56); d.rotation.x = Math.PI / 2; const e = v.add(o, new T.CylinderGeometry(0.35, 0.35, 0.4, 16), v.toon('#8d5a1f'), 0, 0, k * 1.62); e.rotation.x = Math.PI / 2; for (let a = 0; a < 8; a++) v.add(o, new T.SphereGeometry(0.09, 8, 6), v.toon('#8d5a1f'), Math.cos(a * 0.785) * 0.7, Math.sin(a * 0.785) * 0.7, k * 1.69, 0); } v.fuse(o); v.shade(o, MOVES); }
  rail(b) { // gestrichelte Linie, die zeigt, wohin das Bauteil fährt
    const v = this.v, B = b.B.blocks[0], c = [B[1] + (B[4] - 1) / 2 + Sim.MID, B[2] + B[5] / 2, B[3] + (B[6] - 1) / 2 + Sim.MID], P = b.stops.map(s => V(c[0] + s.d[0], Math.max(0.3, c[1] + s.d[1]), c[2] + s.d[2])); if (b.B.when || P.length < 2) return; const o = new T.Group(); this.s.add(o);
    for (let i = 0; i < P.length - 1; i++) { const n = Math.ceil(P[i].distanceTo(P[i + 1]) / 0.8); for (let k = 0; k <= n; k++) v.add(o, new T.SphereGeometry(0.09, 8, 6), v.toon('#c98b3c'), ...P[i].clone().lerp(P[i + 1], k / n).toArray(), 0.02).castShadow = false; } v.fuse(o);
  }
  grey(b, i) { // Kopf und Fuß der Riesenschnecke, das Haus darüber ist ein begehbares Bauteil
    const v = this.v, o = new T.Group(), skin = this.skin = v.toon('#a9b2c2', {}), dark = v.toon('#7a8499', {}); o.position.set(b.piv[0] + b.park[0], b.piv[1] + b.park[1] - 3.5, b.piv[2] + b.park[2]); v.rides[i].add(o);
    const g = new T.SphereGeometry(1, 40, 20), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), w = 0.62 + 0.38 * Math.cos((x - 0.1) * 1.3); p.setXYZ(k, x * 8.4, 1.15 + Math.max(-0.55, y) * 2 + Math.max(0, x - 0.55) ** 2 * 7, z * 5.1 * w); } g.computeVertexNormals(); this.foot = v.add(o, g, skin, 0, 0, 0, 0.1);
    const head = this.head = new T.Group(); head.position.set(7, 2.6, 0); o.add(head); v.add(head, new T.SphereGeometry(1.75, 28, 20), skin, 0, 0.5, 0, 0.09).scale.set(1, 1.1, 1.15); this.eyes = [];
    for (const k of [-1, 1]) { const st = new T.Group(); st.position.set(0.3, 1.7, k * 0.8); st.rotation.set(k * 0.25, 0, -0.18); head.add(st); v.add(st, new T.CylinderGeometry(0.2, 0.3, 2.4, 12), skin, 0, 1.1, 0, 0.07); const e = v.add(st, new T.SphereGeometry(0.68, 22, 16), v.toon('#ffffff'), 0, 2.6, 0, 0.07); v.add(e, new T.SphereGeometry(0.34, 14, 12), v.toon('#141a2e'), 0.45, -0.08, 0, 0); v.add(e, new T.SphereGeometry(0.1, 8, 6), v.toon('#ffffff'), 0.72, 0.12, 0.12, 0); const lid = v.add(e, new T.SphereGeometry(0.73, 22, 10, 0, 6.2832, 0, 1.35), dark, 0, 0.02, 0, 0); this.eyes.push([st, lid]); }
    const mouth = new T.Mesh(new T.TorusGeometry(0.55, 0.09, 8, 20, 2.4), v.toon('#3a4156')); mouth.position.set(1.62, 0.2, 0); mouth.rotation.set(0, Math.PI / 2, 0.37); head.add(mouth); this.mouth = mouth; this.dark = dark; o.traverse(m => { m.castShadow = m.isMesh; }); v.shade(o, MOVES); this.glad = 0; this.big = o;
  }
  update(dt, t) {
    const v = this.v, G = this.G, ease = k => 1 - Math.exp(-k * dt);
    for (const J of this.jets) { const j = J.j; J.k = j.wet && !G.over ? Math.min(1, J.k + dt * 5) : 0; J.b.visible = J.k > 0; J.m.uniforms.k.value = J.k; J.m.uniforms.t.value = t; { const p = v.at, q = v.cam.position, far = !(v.mode === 'play' && (Math.max(p.x, q.x) > j.lo[0] - 1 && Math.min(p.x, q.x) < j.hi[0] + 1 && Math.max(p.z, q.z) > j.lo[2] - 1 && Math.min(p.z, q.z) < j.hi[2] + 1)) || (p.x < j.lo[0] && q.x < p.x); J.m.uniforms.a.value += ((far ? 1 : 0.4) - J.m.uniforms.a.value) * ease(8); } // Wasser zwischen Kamera und Schnecke wird durchsichtiger
      const at = y => [j.lo[0] + Math.random() * J.w[0], y, j.lo[2] + Math.random() * J.w[2]]; if (J.k && Math.random() < dt * 40) v.splash(at(J.c[1] - 2), UP, '#c9efff', 1, 1.2); else if (!j.wet && j.soon > 0 && Math.random() < dt * 34 * j.soon) v.splash(at(j.hi[1] - 0.2), V(0, -1, 0), '#57b8ff', 1, 0.6); }
    for (const p of this.plates) p.b.position.y += ((p.p.on ? -0.14 : 0) - p.b.position.y) * ease(12);
    for (const d of this.drops) { d.s += ((d.p.used ? 0 : 1) - d.s) * ease(9); d.b.visible = d.s > 0.02; d.b.scale.setScalar(d.s); d.b.rotation.y = t * 1.4; d.b.position.y = 0.08 * Math.sin(t * 2.4 + d.p.face); }
    for (const c of this.cages) { c.k += ((c.s.free ? 0 : 1) - c.k) * ease(6); c.o.visible = c.k > 0.02; c.o.scale.set(1, Math.max(0.01, c.k), 1); }
    if (G.won) for (const g of G.W.goals) if (g.done && !g.dry && Math.random() < dt * 60) { const b = G.W.bodies[g.body], p = b ? G.out(b, [g.x, g.y, g.z]) : [g.x, g.y, g.z]; v.splash([p[0], p[1] + (g.type === 'spring' ? 4.2 : 3), p[2]], UP, Math.random() * 4 | 0, 2, 2.2); }
    if (this.big) {
      this.glad += ((G.won ? 1 : G.W.goals.filter(g => g.done).length * 0.22) - this.glad) * ease(1.5); const k = this.glad, s = Math.sin(t * 2.2); this.skin.color.set('#a9b2c2').lerp(new T.Color('#ff9d5c'), k); this.dark.color.set('#7a8499').lerp(new T.Color('#e0642e'), k);
      this.foot.scale.set(1 + 0.025 * s, 1 - 0.03 * s, 1); this.head.position.y = 2.6 + 0.18 * Math.sin(t * 1.1); this.head.rotation.z = -0.12 + 0.12 * k + 0.05 * Math.sin(t * 0.8); this.eyes.forEach(([st, lid], i) => { st.rotation.x = (i ? 1 : -1) * 0.25 + 0.06 * Math.sin(t * 1.3 + i); lid.rotation.z = (t * 0.6) % 4 < 0.14 ? -1.2 : -0.45 + 0.75 * k; }); this.mouth.rotation.z = k > 0.7 ? 0.37 + Math.PI : 0.37;
    }
  }
}

// ---------- Hüte und Schneckenhäuser, freigeschaltet mit den Perlen der Hauptkampagne ----------
const HATS = [['ohne', 'Ohne Hut', 0], ['stroh', 'Strohhut', 4], ['blume', 'Blume', 9], ['matrose', 'Matrosenmütze', 15], ['party', 'Partyhut', 22], ['krone', 'Krone', 32]];
const HOMES = [['glatt', 'Glatt', 0], ['streifen', 'Streifen', 6], ['punkte', 'Punkte', 12], ['stern', 'Sterne', 18], ['gold', 'Gold', 27], ['regenbogen', 'Regenbogen', -1]]; // -1: für den Sieg im Finale
const Tracht = { HATS, HOMES, hat: 'ohne', home: 'glatt',
  dress(v, sn, shell, body) {
    if (sn.guard) { const o = new T.Group(); o.position.set(0, 0.42, 0); shell.add(o); v.add(o, new T.SphereGeometry(0.3, 18, 9, 0, 6.2832, 0, 1.5708), v.toon('#8d9bb8'), 0, 0, 0, 0.03); v.add(o, new T.CylinderGeometry(0.34, 0.34, 0.05, 18), v.toon('#5b6785'), 0, 0.01, 0, 0.02); v.add(o, new T.ConeGeometry(0.07, 0.3, 10), v.toon('#ffc414'), 0, 0.42, 0, 0.02); return; }
    if (sn !== v.game.human) return; const tank = sn.role === 'tank', o = new T.Group(); o.position.set(0, tank ? 0.66 : 0.42, 0); shell.add(o); const A = (g, c, x = 0, y = 0, z = 0, w = 0.025) => v.add(o, g, v.toon(c), x, y, z, w);
    if (this.hat === 'stroh') { A(new T.CylinderGeometry(0.44, 0.46, 0.05, 24), '#f0cd6b', 0, 0.03); A(new T.CylinderGeometry(0.2, 0.25, 0.22, 20), '#f0cd6b', 0, 0.15); A(new T.CylinderGeometry(0.245, 0.255, 0.07, 20), '#e0284a', 0, 0.09, 0, 0); }
    if (this.hat === 'blume') { A(new T.CylinderGeometry(0.025, 0.025, 0.3, 6), '#1c9a55', 0, 0.13, 0, 0.015); for (let i = 0; i < 6; i++) A(new T.SphereGeometry(0.1, 10, 8), '#ffffff', Math.cos(i * 1.047) * 0.14, 0.32, Math.sin(i * 1.047) * 0.14); A(new T.SphereGeometry(0.1, 12, 10), '#ffc414', 0, 0.35); }
    if (this.hat === 'matrose') { A(new T.CylinderGeometry(0.3, 0.24, 0.14, 22), '#ffffff', 0, 0.16); A(new T.CylinderGeometry(0.245, 0.245, 0.1, 22), '#24304f', 0, 0.05); A(new T.SphereGeometry(0.06, 10, 8), '#e0284a', 0, 0.25); }
    if (this.hat === 'party') { A(new T.ConeGeometry(0.22, 0.52, 20), '#14c4c4', 0, 0.25); A(new T.SphereGeometry(0.08, 10, 8), '#ffc414', 0, 0.53); for (let i = 0; i < 5; i++) A(new T.SphereGeometry(0.04, 8, 6), '#ff3b5c', Math.cos(i * 1.257) * 0.14, 0.17, Math.sin(i * 1.257) * 0.14, 0); }
    if (this.hat === 'krone') { A(new T.CylinderGeometry(0.27, 0.24, 0.16, 20), '#ffc414', 0, 0.09); for (let i = 0; i < 6; i++) { const x = Math.cos(i * 1.047) * 0.235, z = Math.sin(i * 1.047) * 0.235; A(new T.ConeGeometry(0.07, 0.17, 8), '#ffc414', x, 0.24, z, 0.02); A(new T.SphereGeometry(0.04, 8, 6), i % 2 ? '#ff3b5c' : '#1c8dff', x * 1.1, 0.1, z * 1.1, 0); } }
    const H = (g, c, x, y, z, w = 0.015) => v.add(shell, g, v.toon(c), x, y, z, w), ring = (x, r, c) => { H(new T.TorusGeometry(r, 0.035, 8, 26), c, x, 0, 0, 0).rotation.y = Math.PI / 2; }, dots = f => { for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.5, y = Math.cos(a) * 0.36, z = Math.sin(a) * 0.36; f(sx * 0.21, y, z, i); } };
    if (this.home === 'streifen') for (const [x, r] of [[-0.24, 0.325], [-0.08, 0.435], [0.08, 0.435], [0.24, 0.325]]) ring(x, r, '#ffffff'); if (this.home === 'regenbogen') [[-0.28, 0.27, '#ff3b5c'], [-0.17, 0.39, '#ff8a1f'], [-0.06, 0.44, '#ffc414'], [0.06, 0.44, '#17b04b'], [0.17, 0.39, '#1c8dff'], [0.28, 0.27, '#9a4dff']].forEach(r => ring(...r));
    if (this.home === 'punkte') dots((x, y, z) => H(new T.SphereGeometry(0.075, 10, 8), '#ffffff', x, y, z)); if (this.home === 'stern') dots((x, y, z, i) => { const s = H(new T.OctahedronGeometry(0.1, 0), '#ffc414', x, y, z, 0); s.rotation.set(i, i * 2, 0); });
    if (this.home === 'gold') { const b = H(new T.SphereGeometry(0.455, 22, 16), '#ffc21a', 0, 0, 0, 0); b.scale.set(0.8, 1, 1); }
  } };
window.QuelleBild = QuelleBild; window.Tracht = Tracht;
})();
