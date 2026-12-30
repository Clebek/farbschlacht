// Farbschlacht: 3D-Darstellung (Three.js r160). Liest nur aus dem Spielzustand von sim.js.
(function () {
'use strict';
const T = THREE, { DIRS, TANG, ROLES } = Sim;
const COL = ['#ff3b5c', '#ffc414', '#17b04b', '#1c8dff'];           // Teamfarben
const MIXC = { '01': '#ff8a1f', '12': '#a8d91c', '23': '#14c4c4', '30': '#9a4dff' };
const MIXD = COL.map(c => '#' + new T.Color(c).multiplyScalar(0.55).getHexString()); // nächste Schicht auf einem schon fertigen Ziel
const INK = 0x24304f;
const V = (x, y, z) => new T.Vector3(x, y, z), C = c => new T.Color(c);
const dirV = DIRS.map(d => V(...d));
const STILL = 1, MOVES = 2; // Ebenen für Schatten: unbewegte Teile werden einmal gezeichnet und behalten, bewegte jedes Bild
const LEVELS = { hoch: [1.75, 1], mittel: [1, 1], niedrig: [0.7, 0], sparsam: [0.7, 0, 1] }; // Auflösung, Schatten, vereinfachte Stadt
const AUTO = [[1.75, 1], [1.4, 1], [1.2, 1], [1, 1], [0.85, 1], [0.7, 1], [0.7, 0]];

class View {
  constructor(canvas, plain) { // plain: ohne Kantenglättung, das lässt sich später nicht mehr umschalten
    this.plain = !!plain; this.r = new T.WebGLRenderer({ canvas, antialias: !plain, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFSoftShadowMap; this.keepShadows(); this.gpuTimer(); this.quality = 'auto'; this.q = 0;
    this.cam = new T.PerspectiveCamera(58, 1, 0.1, 400);
    const g = new T.DataTexture(new Uint8Array([120, 195, 255]), 3, 1, T.RedFormat); g.needsUpdate = true; this.grad = g;
    this.up = V(0, 1, 0); this.fwd = V(1, 0, 0); this.pitch = 0.5; this.dist = 7; this.at = V(0, 0, 0); this.time = 0; this.shake = 0;
    this.size();
  }
  size() { this.r.setPixelRatio(this.ratio()); const w = innerWidth, h = innerHeight; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 76 : 58; this.cam.updateProjectionMatrix(); }

  // Handys rechnen in wenigen, großen Pixeln: 844 x 390 statt 1920 x 1080. Dieselbe Stufe braucht dort mehr Punkte je Pixel, sonst wird das Bild grob
  ratio() { const k = this.touch ? Math.min(2, Math.max(1, 1200 / Math.min(innerWidth, innerHeight))) : 1; return Math.min(devicePixelRatio || 1, this.level()[0] * k); }
  setTouch(on) { if (!!this.touch === on) return; this.touch = on; this.size(); }

  // ---------- Aufbau einer Partie ----------
  load(game) {
    this.film = null; if (this.scene) { this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); this.ptex.dispose(); } this.flags = []; this.lamps = []; this.mats = new Map();
    this.game = game; const W = game.W, s = this.scene = new T.Scene();
    s.fog = new T.Fog(0xbfe9f7, 60, 170);
    const hemi = new T.HemisphereLight(0xffffff, 0xcfe2ff, 1.75); s.add(hemi); this.hemi = hemi;
    const sun = this.sun = new T.DirectionalLight(0xfff1d8, 2.1); sun.position.set(Sim.MID + 26 * Sim.K, 44 * Sim.K, Sim.MID + 18 * Sim.K); sun.target.position.set(Sim.MID, 5, Sim.MID); s.add(sun, sun.target);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = c.bottom = -36 * Sim.K; c.right = c.top = 36 * Sim.K; c.near = 5; c.far = 110 * Sim.K; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    this.makeSky(s); this.makeSea(s, W); this.rides = (W.bodies || []).map(() => { const g = new T.Group(); g.matrixAutoUpdate = false; s.add(g); return g; }); this.makeCity(s, W); this.mix = 1; this.carry();
    this.goals = W.goals.map(g => { const b = this.rides[g.body], v = this.makeGoal(b || s, g); if (b) this.shade(v.o, MOVES); return v; }); this.block = this.goals.filter(v => !this.rides[v.g.body]).map(v => [v.o, v.h, v.g.r ? v.g.r + 0.75 : 1.75]); W.bases.forEach(b => { if (!b.start) this.makeBase(s, b); }); this.makeFinds(s, game);
    this.snails = game.snails.map(x => this.makeSnail(s, x));
    this.makeDrops(s); this.makeRain(s); this.makePalms(s, W); this.saga = game.saga ? new QuelleBild(this, s, game) : null;
    this.rainAmt = this.hot = this.pRain = this.pHeat = 0; this.seaY = game.sea ?? Sim.EBB; this.mode = 'orbit'; this.orbit = 0.6; this.over = 0; this.still = false; this.applyQuality();
  }
  makeSky(s) {
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { d: { value: 0 }, o: { value: 0 } },
      vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 p;uniform float d,o;
        float h(vec2 q){return fract(sin(dot(q,vec2(41.3,289.1)))*4375.5);}
        float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){float y=p.y;vec3 c=mix(vec3(.78,.94,.98),vec3(.17,.56,.91),smoothstep(-.02,.65,y));
        vec2 q=p.xz/(abs(y)+.18)*1.6;float k=n(q)*.6+n(q*2.1)*.4;float cl=smoothstep(.6-.25*d,.66-.2*d,k)*smoothstep(.03,.2,y);
        c=mix(c,mix(vec3(1.),vec3(.55,.6,.7),d),cl);c=mix(c,vec3(.42,.49,.6),d*.7);c=mix(c,mix(vec3(1.,.86,.55),vec3(1.,.66,.30),smoothstep(0.,.8,y)),o*.62);float su=dot(p,normalize(vec3(26.,44.,18.)));c=mix(c,vec3(1.,.97,.8),smoothstep(.985-.03*o,.99-.028*o,su));gl_FragColor=vec4(c,1.);}` });
    this.skyMat = m; const o = new T.Mesh(new T.SphereGeometry(190, 24, 16), m); o.position.set(Sim.MID, 0, Sim.MID); s.add(o);
  }
  // Abstand zur Küste je Meter, für Brandung und Farbe des Wassers. Rot: bei Ebbe, Grün: bei Flut
  coast(W) {
    const n = 128, o = Sim.MID - n / 2, d = new Uint8Array(n * n * 2), far = 31;
    [0, 5].forEach((y, c) => {
      const row = new Float32Array(n * n).fill(far);
      for (let z = 0; z < n; z++) { let k = far; for (let x = 0; x < n; x++) { k = W.solid(x + o, y, z + o) ? 0 : k + 1; row[z * n + x] = Math.min(far, k); } k = far; for (let x = n - 1; x >= 0; x--) { k = W.solid(x + o, y, z + o) ? 0 : k + 1; if (k < row[z * n + x]) row[z * n + x] = k; } }
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { let m = far * far; for (let j = Math.max(0, z - far); j <= Math.min(n - 1, z + far); j++) m = Math.min(m, row[j * n + x] ** 2 + (j - z) ** 2); d[(z * n + x) * 2 + c] = Math.min(far, Math.sqrt(m)) * 8; }
    });
    const t = new T.DataTexture(d, n, n, T.RGFormat); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
  }
  makeSea(s, W) {
    if (this.shore) this.shore.dispose(); this.shore = this.coast(W);
    const m = this.seaMat = new T.ShaderMaterial({ fog: false, uniforms: { t: { value: 0 }, d: { value: 0 }, m: { value: Sim.MID }, sh: { value: 0 }, co: { value: this.shore } },
      vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 w;uniform float t,d,m,sh;uniform sampler2D co;
        void main(){vec2 q=w.xz-m;float r=length(q),e=0.;vec2 k=texture2D(co,(q+64.5)/128.).rg*31.875;e=mix(k.x,k.y,sh)-.5;
        vec3 c=mix(vec3(.24,.83,.83),vec3(.03,.42,.72),smoothstep(-1.,16.,e));
        float wv=sin(w.x*.9+sin(w.z*.6+t)*1.6+t*.8)*sin(w.z*1.1+sin(w.x*.5-t*.7)*1.5);
        c=mix(c,vec3(.75,.97,.98),smoothstep(.9,.97,wv)*.7*(1.-smoothstep(50.,110.,r)));
        float f=e+.35*sin((w.x+w.z)*1.1+t)+.25*sin((w.x-w.z)*1.7-t*1.3);c=mix(c,vec3(1.),(1.-smoothstep(.75,.95,abs(f-.6-.35*sin(t*.9))))*.85);
        c=mix(c,vec3(.75,.93,.97),smoothstep(70.,185.,r));c=mix(c,c*vec3(.55,.62,.7),d);gl_FragColor=vec4(c,1.);}` });
    const g = new T.CircleGeometry(188, 48); g.rotateX(-Math.PI / 2); g.translate(Sim.MID, 0, Sim.MID); this.sea = new T.Mesh(g, m); s.add(this.sea); this.seaY = Sim.EBB;
  }
  makeCity(s, W) {
    const HOLE = `
        bool inner=!gl_FrontFacing;
        { // Loch in Mauern, die die Sicht auf die eigene Schnecke verdecken; dahinter sieht man die Innenwände
          vec3 ab=uPl-cameraPosition,aw=vG-cameraPosition;float tt=dot(aw,ab)/dot(ab,ab);
          if(inner&&(uHole<.5||tt<1.02))discard;
          if(uHole>.5&&tt<.93&&dot(vG-uPl,uUp)>-.2){float dl=length(aw-ab*tt);float b=hh(floor(gl_FragCoord.xy/2.));if(dl<.35+min(1.,(1.-tt)*3.)*.75+b*.22)discard;}}`;
    // Jedes Feld wird nur dort feiner unterteilt, wo eine Kante gerundet ist
    // Die Stadt liegt in Blöcken vor: Was nicht im Bild ist, fällt weg, und Nahes wird vor Fernem gezeichnet
    const parts = new Map(), CELL = 15, R = Sim.ROUND, o = [0, 0, 0, 0, 0, 0], q4 = [0.62, 0.76, 0.88, 1];
    W.F.forEach(([x, y, z, d], f) => {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), cy = y < Sim.TOWN - 1 ? 0 : 1, ride = W.bodyOf ? W.bodyOf[f] : -1, key = cx + ',' + cy + ',' + cz + ',' + ride; let P = parts.get(key); if (!P) parts.set(key, P = { ride, at: [cx * CELL + 7, cy ? 10 : 2, cz * CELL + 7], pos: [], nor: [], ao: [], uv: [], id: [], dc: [], ax: [], idx: [], far: [] }); const { pos, nor, ao, uv, id, dc, ax } = P;
      const N = DIRS[d], tu = DIRS[TANG[d][0]], tv = DIRS[TANG[d][2]], rd = i => W.rad[f * 4 + i], k = i => W.shape[f * 4 + i];
      const lines = (lo, hi, taper) => { const l = [0]; if (lo) l.push(R * 0.25, R * 0.5, R * 0.75, R); if (taper) { if (!lo) l.push(R); l.push(0.4, 0.5, 0.6, 1 - R); } if (hi) { if (!taper) l.push(1 - R); l.push(1 - R * 0.75, 1 - R * 0.5, 1 - R * 0.25); } l.push(1); return l; };
      const u0 = k(1) && (rd(0) || rd(2)), u1 = k(0) && (rd(1) || rd(3)), v0 = k(3) && (rd(0) || rd(1)), v1 = k(2) && (rd(2) || rd(3));
      const tpV = (k(1) && rd(0) !== rd(2)) || (k(0) && rd(1) !== rd(3)), tpU = (k(3) && rd(0) !== rd(1)) || (k(2) && rd(2) !== rd(3));
      const X = lines(u0, u1, tpU), Y = lines(v0, v1, tpV), a = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => {
        const T1 = (p, r) => W.solid(x + N[0] + tu[0] * p + tv[0] * r, y + N[1] + tu[1] * p + tv[1] * r, z + N[2] + tu[2] * p + tv[2] * r) ? 1 : 0, e1 = T1(u, 0), e2 = T1(0, v), e3 = T1(u, v); return q4[e1 && e2 ? 0 : 3 - e1 - e2 - e3]; });
      const flip = V(...tu).cross(V(...tv)).dot(V(...N)) < 0, b0 = pos.length / 3, w = X.length;
      for (const v of Y) for (const u of X) { W.surf(f, u - 0.5, v - 0.5, o); pos.push(o[0] - P.at[0], o[1] - P.at[1], o[2] - P.at[2]); nor.push(o[3], o[4], o[5]); uv.push(u, v); id.push(f); dc.push(W.deco[f]); ax.push(d === 2 ? 1 : d === 3 ? -1 : d < 2 ? 2 : 3); ao.push((a[0] * (1 - u) + a[1] * u) * (1 - v) + (a[2] * (1 - u) + a[3] * u) * v); }
      const coarse = l => l.map((v, i) => i).filter(i => { const e = Math.min(l[i], 1 - l[i]); return e < 1e-6 || Math.abs(e - R / 2) < 1e-6 || Math.abs(e - R) < 1e-6 || e === 0.5; }), all = l => l.map((v, i) => i);
      for (const [idx, I, J] of [[P.idx, all(X), all(Y)], [P.far, coarse(X), coarse(Y)]]) for (let j = 0; j < J.length - 1; j++) for (let i = 0; i < I.length - 1; i++) { const p = b0 + J[j] * w, q = b0 + J[j + 1] * w, a = I[i], b = I[i + 1], t = [p + a, p + b, q + b, p + a, q + b, q + a]; if (flip) idx.push(t[0], t[2], t[1], t[3], t[5], t[4]); else idx.push(...t); }
    });
    // Farbtextur: 9x9 Messpunkte je Feld (Team, Deckung, Stärke)
    const S = Sim.S; this.per = Math.floor(1024 / S); this.th = Math.ceil(W.nF / this.per) * S; this.tdata = new Uint8Array(1024 * this.th * 4);
    this.ptex = new T.DataTexture(this.tdata, 1024, this.th); this.ptex.needsUpdate = true; this.todo = new Set();
    const U = this.U = { uT: { value: this.ptex }, uW: { value: this.per }, uHeat: { value: 0 }, uC: { value: COL.map(C) }, uPl: { value: V(0, 0, 0) }, uUp: { value: V(0, 1, 0) }, uHole: { value: 0 }, uTime: { value: 0 }, uWet: { value: 0 }, uSea: { value: Sim.EBB }, uTint: { value: new T.Vector3(...W.map.tint) } };
    const make = own => { const m = new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, shadowSide: T.BackSide });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U, own);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        invariant gl_Position;attribute float aAo,aId,aDc,aAx;attribute vec2 aP;uniform mat4 uInv;varying float vAo;varying vec2 vP;varying vec3 vW,vG;flat varying float vId,vDc,vAx;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo=aAo;vP=aP;vId=aId;vDc=aDc;vAx=aAx;vG=(modelMatrix*vec4(position,1.)).xyz;vW=(uInv*vec4(vG,1.)).xyz;'); // vG: Ort in der Welt, vW: Ort auf dem Bauteil, damit Muster mitfahren
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying float vAo;varying vec2 vP;varying vec3 vW,vG;flat varying float vId,vDc,vAx;
        uniform sampler2D uT;uniform float uW,uHole,uTime,uWet,uHeat,uSea;uniform vec3 uC[4],uPl,uUp,uTint;
        float h3(vec3 q){q=fract(q*.1031);q+=dot(q,q.zyx+31.32);return fract((q.x+q.y)*q.z);}
        #ifdef SPAR
        float n3(vec3 q){return .5+.5*sin(q.x*2.1+1.3*sin(q.z*1.7))*sin(q.y*1.9+q.z*1.3+1.1*sin(q.x*1.5));}
        #else
        float n3(vec3 q){vec3 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);vec2 e=vec2(0,1);return mix(mix(mix(h3(i),h3(i+e.yxx),f.x),mix(h3(i+e.xyx),h3(i+e.yyx),f.x),f.y),mix(mix(h3(i+e.xxy),h3(i+e.yxy),f.x),mix(h3(i+e.xyy),h3(i+e.yyy),f.x),f.y),f.z);}
        #endif
        float hh(vec2 q){return fract(sin(dot(q,vec2(41.3,289.1)))*4375.5);}
        float nn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <color_fragment>', `
${HOLE}
        vec2 wq=abs(vAx)<1.5?vW.xz:vAx<2.5?vW.zy:vW.xy;
        vec3 col=mix(vec3(.93,.955,1.),vec3(1.),n3(vW*1.7)*.6+.4);
        #ifndef SPAR
        if(vAx>.5&&vAx<1.5){ // Steinplatten
          vec2 g=wq*1.15,ip=floor(g);float d1=9.,d2=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=ip+vec2(i,j);vec2 r=c+.5+.36*(vec2(hh(c),hh(c+7.3))*2.-1.)-g;float d=dot(r,r);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
          col=mix(col,vec3(.80,.86,.94),(1.-smoothstep(.03,.07,sqrt(d2)-sqrt(d1)))*.55*min(1.,min(min(vP.x,1.-vP.x),min(vP.y,1.-vP.y))*9.+.35));}
        #endif
        { // unter der Stadt: sandiger Boden, feuchter Fels, Flutmarke, unter Wasser blau
          float lo=1.-smoothstep(5.02,5.1,vW.y);
          if(lo>0.){float gr=n3(vW*9.);vec3 low=vAx>.5&&vAx<1.5?mix(vec3(1.,.89,.66),vec3(.93,.79,.54),gr*.6+.4*smoothstep(.45,.6,n3(vW*vec3(.8,1.,2.6)))):mix(vec3(.74,.85,.93),vec3(.60,.74,.86),n3(vW*vec3(1.3,2.6,1.3)));
            if(vAx>1.5||vAx<0.)low=mix(low,vec3(.45,.66,.62),smoothstep(2.4,1.2,vW.y+n3(vW*3.)*1.2)*.6);
            col=mix(col,low,lo);}
          col=mix(col,vec3(.42,.66,.68),(1.-smoothstep(.04,.1,abs(vW.y-5.2+.08*n3(vW*2.))))*step(1.5,vAx)*.6);}
        // Fenster und Türen
        float ink=0.;
        float cut=0.;
        if(vDc>.5){ // vP: Höhe liegt bei allen Wänden auf derselben Achse
          vec2 q;q.y=vW.y-floor(vW.y)-.5;q.x=(vAx<2.5?fract(vW.z+.5):fract(vW.x+.5))-.5;
          float bx=vDc<1.5?max(abs(q.x)-.24,abs(q.y)-.28):max(abs(q.x)-.3,max(q.y-.2,-.6-q.y));
          if(vDc>1.5)bx=min(bx,max(length(q-vec2(0.,.2))-.3,-.6-q.y));
          cut=1.-smoothstep(-.01,.02,bx);float fr=1.-smoothstep(.02,.045,abs(bx));
          if(vDc<1.5)fr=max(fr,(1.-smoothstep(.015,.03,min(abs(q.x),abs(q.y-.04))))*cut);
          col=mix(col,vec3(.70,.78,.90),cut);ink=max(ink,fr*.9);}
        col=mix(col,vec3(.60,.68,.82),ink*.75);col*=uTint;
        // Farbe: vier Messpunkte mischen; so entsteht eine weiche Kante genau entlang der Spur
        vec2 tp=clamp(vP,0.,.9999)*8.,ti=floor(tp),tf=tp-ti;float fy=floor((vId+.5)/uW);ivec2 org=ivec2(int(vId-fy*uW+.5)*9,int(fy)*9)+ivec2(ti);
        vec4 cv=vec4(0.),lv=vec4(0.);
        for(int j=0;j<2;j++)for(int i=0;i<2;i++){vec4 s=texelFetch(uT,org+ivec2(i,j),0);int t=int(s.r*255.+.5)-1;if(t<0)continue;float w=(i==0?1.-tf.x:tf.x)*(j==0?1.-tf.y:tf.y)*s.g;cv[t]+=w;lv[t]+=w*s.b*255.;}
        int bt=0;for(int i=1;i<4;i++)if(cv[i]>cv[bt])bt=i;float ca=cv[bt];
        if(ca>.2){
          float lev=lv[bt]/ca,sd=ca-.5+(n3(vW*5.)-.5)*.34+(n3(vW*13.)-.5)*.12;float aa=max(fwidth(sd),.02);
          float a=smoothstep(-aa,aa,sd);vec3 pc=uC[bt],dark=pc*pc*.55+pc*.38;
          float L2=smoothstep(1.3,1.7,lev),L3=smoothstep(2.3,2.7,lev);
          // dünn: wässrige Lasur, der Stein scheint durch
          vec3 thin=mix(col,pc,.34+.2*smoothstep(.35,.65,n3(vW*vec3(2.6)+4.)));thin=mix(thin,pc,(1.-smoothstep(.03,.2,sd))*.55);
          // mittel: satte, glatte Farbe. dick: deutlich dunklerer Ton mit noch dunklerem Rand und ruhigen, weichen Wülsten, ohne helle Stellen
          float lump=smoothstep(.35,.65,n3(vW*3.2+20.));vec3 deep=pc*pc*.42+pc*.13,fat=deep*mix(.86,1.06,lump);
          vec3 k=mix(thin,mix(pc,fat,L3),L2);
          float rim=1.-smoothstep(.06,mix(.16,.3,L3),sd);k=mix(k,mix(pc*.8,deep*.6,L3),rim*L2*mix(.6,.9,L3));
          
        #ifndef SPAR
          float gl=smoothstep(.66,.7,n3(vW*vec3(3.4,4.6,3.4)+11.))*smoothstep(.25,.42,sd)*.2*L2*(1.-L3);k=mix(k,vec3(1.),gl*(1.-uHeat));
        #endif
          if(uHeat>.01){vec2 g=wq*2.6,ip=floor(g);float d1=9.,d2=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=ip+vec2(i,j);vec2 r=c+.5+.42*(vec2(hh(c),hh(c+3.1))*2.-1.)-g;float d=dot(r,r);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
            float cr=1.-smoothstep(.03,.09,sqrt(d2)-sqrt(d1));k=mix(k,mix(k*.88+.08,dark*.7,cr),uHeat);}
          k=mix(k,k*.7,max(ink*.6,cut*.25));col=mix(col,k,a);}
        col=mix(col,col*vec3(.72,.80,.92),uWet*.7);
        col=mix(col,col*vec3(.30,.62,.78),(1.-smoothstep(uSea-.12,uSea,vG.y))*.75);
        if(inner)col=vec3(.60,.68,.82);
        diffuseColor.rgb*=col*vAo;`);
    }; m.depthWrite = false; return m; };
    const m = make({ uInv: { value: new T.Matrix4() } }), rides = this.rides.map(g => make({ uInv: { value: g.inv = new T.Matrix4() }, uTint: { value: new T.Vector3(1, 0.93, 0.8) } })); this.cityMats = [m, ...rides]; // bewegliche Bauteile sind aus wärmerem Stein
    // Zuerst nur die Tiefe, dann die teure Farbe allein für das, was wirklich zu sehen ist
    const deep = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { uPl: U.uPl, uUp: U.uUp, uHole: U.uHole }, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      vertexShader: 'invariant gl_Position;varying vec3 vG;void main(){vG=(modelMatrix*vec4(position,1.)).xyz;vec4 mvPosition=vec4(position,1.);mvPosition=modelViewMatrix*mvPosition;gl_Position=projectionMatrix*mvPosition;}',
      fragmentShader: `varying vec3 vG;uniform float uHole;uniform vec3 uPl,uUp;float hh(vec2 q){return fract(sin(dot(q,vec2(41.3,289.1)))*4375.5);}void main(){${HOLE}
        gl_FragColor=vec4(1.);}` });
    this.tris = 0; this.city = [];
    for (const P of parts.values()) {
      const g = new T.BufferGeometry(), A = (k, a, n) => g.setAttribute(k, new T.BufferAttribute(new Float32Array(a), n)); A('position', P.pos, 3); A('normal', P.nor, 3); A('aAo', P.ao, 1); A('aP', P.uv, 2); A('aId', P.id, 1); A('aDc', P.dc, 1); A('aAx', P.ax, 1); g.setIndex(P.idx); this.tris += P.idx.length / 3; g.computeBoundingSphere();
      const f = new T.BufferGeometry(); for (const k in g.attributes) f.setAttribute(k, g.attributes[k]); f.setIndex(P.far); f.boundingSphere = g.boundingSphere;
      const on = P.ride >= 0, mesh = new T.Mesh(g, on ? rides[P.ride] : m), pre = new T.Mesh(g, deep); mesh.position.set(...P.at); mesh.castShadow = mesh.receiveShadow = true; mesh.layers.enable(on ? MOVES : STILL); mesh.renderOrder = -1; pre.renderOrder = -2; mesh.add(pre); (on ? this.rides[P.ride] : s).add(mesh); this.city.push([mesh, pre, g, on ? g : f]);
    }
    for (let f = 0; f < W.nF; f++) this.put(f);
  }
  put(f) { const g = this.film || this.game, S = Sim.S, d = this.tdata, x0 = f % this.per * S, y0 = (f / this.per | 0) * S; for (let j = 0, q = f * S * S; j < S; j++) for (let i = 0, o = ((y0 + j) * 1024 + x0) * 4; i < S; i++, q++, o += 4) { d[o] = g.own[q] + 1; d[o + 1] = g.amt[q]; d[o + 2] = g.lev[q]; d[o + 3] = 255; } this.todo.add(f); }
  // Nur geänderte Felder an die Grafikkarte schicken, benachbarte zusammen
  upload() {
    const D = this.todo; if (!D.size) return; const r = this.r, gl = r.getContext(), tex = r.properties.get(this.ptex).__webglTexture;
    if (!tex || this.ptex.version !== r.properties.get(this.ptex).__version) { D.clear(); this.ptex.needsUpdate = true; return; } // noch nie gezeichnet: Three.js lädt alles
    const S = Sim.S, per = this.per, rows = new Map(); for (const f of D) { const y = f / per | 0; let a = rows.get(y); if (!a) rows.set(y, a = []); a.push(f % per); } D.clear();
    r.state.activeTexture(); r.state.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 1024);
    for (const [y, a] of rows) { a.sort((p, q) => p - q); for (let i = 0; i < a.length;) { let j = i; while (j + 1 < a.length && a[j + 1] - a[j] <= 3) j++; const x = a[i] * S; gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y * S, (a[j] - a[i] + 1) * S, S, gl.RGBA, gl.UNSIGNED_BYTE, this.tdata, (y * S * 1024 + x) * 4); i = j + 1; } }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  }

  // ---------- Bausteine ----------
  toon(c, o) { // gleiche Farben teilen sich ein Material; mit eigenen Angaben (o) entsteht immer ein neues
    if (o) return new T.MeshToonMaterial(Object.assign({ color: c, gradientMap: this.grad }, o));
    const k = new T.Color(c).getHex(); let m = this.mats.get(k); if (!m) { this.mats.set(k, m = new T.MeshToonMaterial({ color: c, gradientMap: this.grad })); m.plain = true; } return m;
  }
  flat(c) { return this.own('flat' + c, () => new T.MeshBasicMaterial({ color: c })); }
  own(name, make) { let m = this.mats.get(name); if (!m) this.mats.set(name, m = make()); return m; }
  // Umriss: dieselbe Form, um w nach außen geschoben und nur von hinten sichtbar
  ink(geo, w = 0.035) {
    const g = new T.BufferGeometry(), p = geo.attributes.position, n = geo.attributes.normal, a = new Float32Array(p.count * 3), v = V(0, 0, 0);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(n, i).normalize(); a[i * 3] = p.getX(i) + v.x * w; a[i * 3 + 1] = p.getY(i) + v.y * w; a[i * 3 + 2] = p.getZ(i) + v.z * w; }
    g.setAttribute('position', new T.BufferAttribute(a, 3)); g.setAttribute('normal', n); g.setIndex(geo.index); return new T.Mesh(g, this.own('ink', () => new T.MeshBasicMaterial({ color: INK, side: T.BackSide })));
  }
  add(p, geo, mat, x = 0, y = 0, z = 0, o = 0.035) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = false; if (o) m.add(this.ink(geo, o)); p.add(m); return m; }
  // Fasst alle Teile einer Figur zusammen, die sich nicht gegeneinander bewegen. moves: Teile, die für sich beweglich bleiben
  fuse(root, moves = []) {
    const stop = new Set(moves), white = this.own('bunt', () => { const m = new T.MeshToonMaterial({ gradientMap: this.grad, vertexColors: true }); m.plain = true; return m; });
    const run = top => {
      const bins = new Map(), gone = [], next = [];
      const walk = (o, M) => { for (const c of o.children) {
        if (stop.has(c)) { next.push(c); continue; } c.updateMatrix(); const L = M.clone().multiply(c.matrix), m = c.material;
        if (c.isMesh && !m.transparent && c.geometry.index !== undefined) { const mat = m.plain ? white : m, k = mat.uuid + c.castShadow; let b = bins.get(k); if (!b) bins.set(k, b = { mat, cast: c.castShadow, L: [] }); b.L.push([c.geometry, L, m]); gone.push(c); } walk(c, L); } };
      walk(top, new T.Matrix4());
      const G = new Set(gone); for (const c of gone) { for (const k of c.children.slice()) if (!G.has(k)) top.attach(k); c.removeFromParent(); }
      for (const b of bins.values()) {
        let nv = 0, ni = 0; for (const [g] of b.L) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
        const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), K = b.mat === white ? new Float32Array(nv * 3) : null, I = new Uint16Array(ni), v = V(0, 0, 0), nm = new T.Matrix3(); let o = 0, q = 0; if (nv > 65535) throw new Error('Zu viele Punkte');
        for (const [g, L, m] of b.L) { const p = g.attributes.position, n = g.attributes.normal; nm.getNormalMatrix(L); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(L).toArray(P, (o + i) * 3); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(N, (o + i) * 3); if (K) m.color.toArray(K, (o + i) * 3); } const c = g.index ? g.index.count : p.count; for (let i = 0; i < c; i++) I[q++] = o + (g.index ? g.index.getX(i) : i); o += p.count; g.dispose(); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); if (K) g.setAttribute('color', new T.BufferAttribute(K, 3)); g.setIndex(new T.BufferAttribute(I, 1)); const x = new T.Mesh(g, b.mat); x.castShadow = b.cast; top.add(x);
      }
      next.forEach(run);
    };
    run(root);
  }
  shade(o, layer) { o.traverse(m => { if (m.isMesh) { m.layers.disable(STILL); m.layers.disable(MOVES); m.layers.enable(layer); } }); }
  // Material, das sich von unten nach oben mit bis zu drei Farben füllt
  fillMat(y0, y1) {
    const m = this.toon(0xffffff, {}), u = { uB: { value: [C('#fff'), C('#fff'), C('#fff'), C('#fff'), C('#f4f8ff')] }, uS: { value: new T.Vector4() }, uR: { value: new T.Vector2(y0, y1) }, uTime: this.U.uTime };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vF;uniform vec3 uB[5];uniform vec4 uS;uniform vec2 uR;uniform float uTime;')
        .replace('#include <color_fragment>', `float fy=(vF.y-uR.x)/(uR.y-uR.x)+.022*sin(vF.x*5.+uTime*3.)*sin(vF.z*5.-uTime*2.);
          vec3 fc=fy<uS.x?uB[0]:fy<uS.y?uB[1]:fy<uS.z?uB[2]:fy<uS.w?uB[3]:uB[4];float ln=min(min(abs(fy-uS.x),abs(fy-uS.y)),min(abs(fy-uS.z),abs(fy-uS.w)));if(uS.w>.02&&ln<.012)fc=mix(fc,vec3(1.),.6);diffuseColor.rgb*=fc;`);
    };
    m.fill = u; return m;
  }
  makeGoal(s, g) {
    const o = new T.Group(); o.position.set(g.x, g.y, g.z); s.add(o); const v = { g, o, bounce: 0, shown: Sim.ALL.map(() => 0), h: 3 }, gray = this.toon('#c9d4e8'), white = this.toon('#ffffff');
    const L = (pts, n = 28) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), n);
    if (g.type === 'dome') {
      const m = v.mat = this.fillMat(g.y, g.y + 2.5); v.h = 3.4;
      this.add(o, new T.CylinderGeometry(1.42, 1.48, 0.7, 28), m, 0, 0.35); this.add(o, new T.SphereGeometry(1.4, 28, 14, 0, 6.2832, 0, 1.5708), m, 0, 0.7);
      this.add(o, new T.CylinderGeometry(0.13, 0.2, 0.45, 10), gray, 0, 2.25); this.add(o, new T.BoxGeometry(0.1, 0.7, 0.1), gray, 0, 2.75); this.add(o, new T.BoxGeometry(0.42, 0.1, 0.1), gray, 0, 2.85);
      this.add(o, new T.TorusGeometry(1.47, 0.13, 10, 36), this.toon(COL[g.team]), 0, 0.72).rotation.x = Math.PI / 2; // Ring und Fahne zeigen, wem die Kuppel gehört
      const pole = this.add(o, new T.CylinderGeometry(0.05, 0.05, 2.6, 8), gray, 1.3, 1.9, 1.3, 0.02), f = new T.Mesh(new T.PlaneGeometry(1.3, 0.8, 10, 1).translate(0.68, 0, 0), this.toon(COL[g.team], { side: T.DoubleSide })); f.position.y = 0.9; pole.add(f); this.flags.push(f);
    } else if (g.type === 'mill') {
      const m = v.mat = this.fillMat(g.y, g.y + 3.7); v.h = 4.6;
      this.add(o, new T.CylinderGeometry(1.12, 1.42, 2.7, 26), m, 0, 1.35); this.add(o, new T.ConeGeometry(1.35, 1.1, 26), m, 0, 3.2);
      const w = v.spin = new T.Group(), a = Math.atan2(g.x - Sim.MID, g.z - Sim.MID); const hub = new T.Group(); hub.rotation.y = a; hub.position.y = 2.6; o.add(hub); w.position.z = 1.62; hub.add(w);
      this.add(w, new T.SphereGeometry(0.2, 12, 10), gray);
      v.sails = [0, 1].map(() => this.toon('#ffffff', { side: T.DoubleSide })); for (let i = 0; i < 8; i++) { const b = new T.Group(); b.rotation.z = i * Math.PI / 4; w.add(b); this.add(b, new T.BoxGeometry(0.06, 1.7, 0.06), gray, 0, 0.85, 0, 0.02); const sh = new T.Shape(); sh.moveTo(0, 0.45); sh.lineTo(0, 1.65); sh.lineTo(0.62, 1.25); b.add(new T.Mesh(new T.ShapeGeometry(sh), v.sails[i % 2])); }
    } else if (g.type === 'amph') {
      const m = v.mat = this.fillMat(g.y + 0.2, g.y + 3.2); v.h = 4.1;
      const pts = [[0.02, 0.15], [0.62, 0.15], [0.55, 0.35], [0.8, 0.7], [1.2, 1.3], [1.32, 1.8], [1.18, 2.3], [0.75, 2.65], [0.48, 2.85], [0.46, 3.2], [0.7, 3.35], [0.66, 3.5], [0.4, 3.45], [0.36, 3.0]];
      const c = new T.SplineCurve(pts.map(p => new T.Vector2(...p))).getPoints(40).map(p => [Math.max(0.01, p.x), p.y]); this.add(o, L(c, 30), m);
      for (const sgn of [-1, 1]) { const h = this.add(o, new T.TorusGeometry(0.42, 0.1, 10, 18, 3.6), m, sgn * 0.88, 2.78); h.rotation.z = sgn > 0 ? -1.3 : 1.3 - 0.45; }
      const pc = MIXC['' + g.pair[0] + g.pair[1]]; const band = this.add(o, new T.CylinderGeometry(1.345, 1.335, 0.16, 30, 1, true), this.toon(pc, { side: T.DoubleSide }), 0, 1.78, 0, 0); v.band = band;
      this.add(o, new T.CylinderGeometry(1.3, 1.4, 0.2, 24), gray, 0, 0.1);
    } else if (g.type === 'light') {
      const m = v.mat = this.fillMat(g.y + 0.5, g.y + 7.2); v.h = 10;
      this.add(o, new T.CylinderGeometry(1.4, 1.48, 0.55, 28), gray, 0, 0.27); this.add(o, new T.CylinderGeometry(0.82, 1.3, 6.7, 28), m, 0, 3.85);
      this.add(o, new T.CylinderGeometry(1.15, 1.0, 0.25, 24), gray, 0, 7.3); v.lamp = this.add(o, new T.CylinderGeometry(0.62, 0.62, 1.1, 18), new T.MeshBasicMaterial({ color: 0xdfe9f5 }), 0, 7.95);
      this.add(o, new T.ConeGeometry(0.95, 0.9, 22), gray, 0, 8.95); this.add(o, new T.SphereGeometry(0.16, 10, 8), gray, 0, 9.45);
      const b = v.beam = new T.Group(); b.position.y = 7.95; const bm = new T.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.32, depthWrite: false, side: T.DoubleSide });
      for (const q of [0, 1]) { const c = new T.ConeGeometry(3.2, 22, 20, 1, true); c.translate(0, -11, 0); const k = new T.Mesh(c, bm); k.rotation.z = q ? Math.PI / 2 : -Math.PI / 2; b.add(k); } b.visible = false; o.add(b);
    } else if (g.type === 'shell') { // offene Muschel mit Perle
      const m = v.mat = this.fillMat(g.y + 0.25, g.y + 2.5); v.h = 3.1;
      const half = up => { const a = new T.SphereGeometry(1.35, 30, 12, 0, 6.2832, 0, 1.5708), p = a.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.07 * Math.cos(Math.atan2(x, z + 1.35) * 22); p.setXYZ(i, x * k, y * 0.42 * up, z * k); } a.computeVertexNormals(); return a; };
      m.side = T.DoubleSide; this.add(o, half(-1), m, 0, 0.72); const lid = this.add(o, half(1), m, 0, 0.95, -0.35); lid.rotation.x = -0.95; lid.position.set(0, 1.5, -0.62);
      v.pearl = this.add(o, new T.SphereGeometry(0.42, 22, 16), new T.MeshBasicMaterial({ color: 0xfffbe8 }), 0, 0.95, 0.1); this.add(o, new T.CylinderGeometry(0.9, 1.2, 0.3, 20), gray, 0, 0.15);
      const lamp = new T.PointLight(0xbfeaff, 9, 11, 1.4); lamp.position.set(0, 3, 0); o.add(lamp); this.lamps.push(lamp);
    } else if (g.type === 'spring') { // Brunnen mit drei Schalen, der große reicht bis über die Empore
      const k = g.r > 1 ? 1.68 : 1, m = v.mat = this.fillMat(g.y + 0.2, g.y + 2.9 * k); v.h = 3.6 * k;
      this.add(o, L([[0.01, 0], [1.4, 0], [1.46, 0.55], [1.3, 0.62], [1.2, 0.4], [0.3, 0.36], [0.22, 1.2], [0.9, 1.42], [0.94, 1.6], [0.2, 1.55], [0.15, 2.2], [0.5, 2.36], [0.52, 2.5], [0.01, 2.46]].map(p => p.map(c => c * k)), 40), m); this.add(o, new T.SphereGeometry(0.2 * k, 18, 12), gray, 0, 2.68 * k);
      const lamp = new T.PointLight(0xffe2a8, 18, 20, 1.2); lamp.position.set(0, 3.6 * k, 0); o.add(lamp); this.lamps.push(lamp);
    } else if (g.type === 'bomb') { // Farbbombe: runder Kessel mit Lunte
      const m = v.mat = this.fillMat(0, 1); v.h = 2.5; o.visible = false; const b = v.bomb = new T.Group(); o.add(b);
      this.add(b, new T.SphereGeometry(0.62, 26, 18), m, 0, 0.72, 0, 0.05); this.add(b, new T.CylinderGeometry(0.22, 0.26, 0.2, 16), this.toon('#2b3760'), 0, 1.36); this.add(b, new T.CylinderGeometry(0.035, 0.035, 0.42, 6), this.toon('#c79a5b'), 0.06, 1.62, 0, 0.02).rotation.z = -0.35;
      v.spark = new T.Mesh(new T.IcosahedronGeometry(0.13, 0), new T.MeshBasicMaterial({ color: 0xffd23c })); v.spark.position.set(0.14, 1.84, 0); b.add(v.spark);
      for (const [x, z] of [[0.45, 0], [-0.25, 0.4], [-0.25, -0.4]]) this.add(b, new T.SphereGeometry(0.13, 10, 8), this.toon('#2b3760'), x, 0.12, z, 0.025);
      v.ring = new T.Mesh(new T.RingGeometry(1.0, 1.12, 40), new T.MeshBasicMaterial({ color: 0x2b3760, transparent: true, opacity: 0.6, side: T.DoubleSide, depthWrite: false })); v.ring.rotation.x = -Math.PI / 2; v.ring.position.y = 0.06; o.add(v.ring);
    } else {
      const m = v.mat = this.fillMat(0.4, 1.7); v.h = 3.6; const k = v.boat = new T.Group(); k.position.y = 0.45; k.rotation.y = -g.ang + Math.PI / 2; o.add(k);
      const hull = new T.SphereGeometry(1, 24, 12, 0, 6.2832, 1.5708, 1.5708); hull.scale(2.1, 1.05, 0.95); const p = hull.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.13 * p.getX(i) ** 2); hull.computeVertexNormals();
      const hm = this.add(k, hull, m, 0, 0.75, 0, 0); m.side = T.DoubleSide; hm.add(this.ink(hull, 0.05));
      this.add(k, new T.CylinderGeometry(0.06, 0.08, 2.4, 8), gray, 0.2, 1.7); const sh = new T.Shape(); sh.moveTo(0, 0); sh.lineTo(0, 1.75); sh.quadraticCurveTo(0.85, 0.9, 1.35, 0); const sail = new T.Mesh(new T.ShapeGeometry(sh), this.toon('#ffffff', { side: T.DoubleSide })); sail.position.set(0.28, 1.05, 0); sail.castShadow = true; k.add(sail); v.sails = [sail.material];
    }
    this.fuse(o, [v.spin, v.boat, v.bomb, v.beam, ...this.flags]); this.shade(o, v.boat || v.bomb ? MOVES : STILL); if (v.spin) this.shade(v.spin, MOVES); return v;
  }
  // Kampagne: Farbtöpfe und Perlen, sie stehen auch an Wänden und Decken
  makeFinds(s, G) {
    this.finds = []; for (const [k, list] of [['pot', G.pots || []], ['pearl', G.pearls || []]]) for (const p of list) {
      const n = dirV[G.W.dir[p.face]], o = new T.Group(), b = new T.Group(); o.position.set(...G.W.c.subarray(p.face * 3, p.face * 3 + 3)); o.quaternion.setFromUnitVectors(V(0, 1, 0), n); o.add(b); (this.rides[G.W.bodyOf ? G.W.bodyOf[p.face] : -1] || s).add(o);
      if (k === 'pot') {
        const c = this.toon(COL[G.human.team]), w = this.toon('#ffffff', { side: T.DoubleSide }); this.add(b, new T.CylinderGeometry(0.42, 0.33, 0.6, 20, 1, true), w, 0, 0.32); this.add(b, new T.CylinderGeometry(0.39, 0.39, 0.06, 20), c, 0, 0.56, 0, 0); this.add(b, new T.TorusGeometry(0.42, 0.05, 8, 22), this.toon('#ffc414'), 0, 0.62, 0, 0.02).rotation.x = Math.PI / 2;
        for (let i = 0; i < 4; i++) { const a = i * 1.7, h = 0.16 + i % 2 * 0.12; this.add(b, new T.CapsuleGeometry(0.075, h, 4, 8), c, Math.cos(a) * 0.42, 0.56 - h / 2, Math.sin(a) * 0.42, 0); }
      } else { this.add(b, new T.SphereGeometry(0.27, 20, 14), new T.MeshBasicMaterial({ color: 0xfffbe8 }), 0, 0.55, 0, 0.04); const r = this.add(b, new T.TorusGeometry(0.42, 0.035, 8, 26), this.toon('#ffc414'), 0, 0.55, 0, 0); r.rotation.x = 1.2; }
      this.fuse(o, [b]); this.shade(o, MOVES); this.finds.push({ p, b, k, s: 1 });
    }
  }
  makeBase(s, b) {
    const o = new T.Group(); o.position.set(b.x, b.y, b.z); s.add(o); this.block.push([o, 2, 1.75]); const c = this.toon(COL[b.team]), w = this.toon('#ffffff', { side: T.DoubleSide });
    // Farbeimer, der überläuft
    this.add(o, new T.CylinderGeometry(0.85, 0.68, 1.25, 26, 1, true), w, 0, 0.62); this.add(o, new T.CylinderGeometry(0.8, 0.8, 0.1, 24), c, 0, 1.18, 0, 0);
    this.add(o, new T.TorusGeometry(0.85, 0.07, 8, 26), this.toon('#9fb0cc'), 0, 1.25, 0, 0.02).rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + b.team, h = 0.35 + (i * 37 % 5) * 0.11; this.add(o, new T.CapsuleGeometry(0.13, h, 4, 10), c, Math.cos(a) * 0.86, 1.2 - h / 2, Math.sin(a) * 0.86, 0); }
    const flag = this.add(o, new T.CylinderGeometry(0.05, 0.05, 3.6, 8), this.toon('#9fb0cc'), 0, 1.8, 0, 0.02); const g = new T.PlaneGeometry(1.5, 0.9, 10, 1); g.translate(0.78, 0, 0); const f = new T.Mesh(g, this.toon(COL[b.team], { side: T.DoubleSide })); f.position.y = 1.35; flag.add(f); this.flags.push(f); this.fuse(o, this.flags); this.shade(o, STILL);
  }
  makePalms(s, W) { // Zypressen am Kai, nur Zierde auf dem Wasser-Rand
    const all = new T.Group(), rocks = this.toon('#e8eef8'); s.add(all); for (let i = 0; i < 26; i++) { const a = i * 2.399, r = 30 * Sim.K + (i * 53 % 34); const g = new T.DodecahedronGeometry(0.7 + (i * 31 % 10) / 8, 0); const m = this.add(all, g, rocks, Sim.MID + Math.cos(a) * r, 0.4, Sim.MID + Math.sin(a) * r, 0.05); m.scale.y = 0.6; m.rotation.y = i; m.castShadow = false; } this.fuse(all);
  }
  makeSnail(s, sn) {
    const R = ROLES[sn.role], root = new T.Group(), body = new T.Group(); root.add(body); s.add(root); const c = this.toon(COL[sn.team]), light = this.toon(C(COL[sn.team]).lerp(C('#fff'), 0.55)), dark = this.toon(C(COL[sn.team]).multiplyScalar(0.55));
    // Körper: vorn hoch, hinten spitz
    const g = new T.SphereGeometry(0.5, 22, 14), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i) * 2; const t = (z + 1) / 2; const w = 0.35 + 0.75 * Math.sin(Math.min(1, t * 0.9 + 0.08) * 2.2), lift = Math.max(0, z - 0.35) ** 2 * 1.1; p.setXYZ(i, x * w * 0.78, Math.max(-0.12, y * 0.62 * (0.45 + 0.75 * t)) + 0.13 + lift, z * 0.62); }
    g.computeVertexNormals(); const foot = this.add(body, g, light);
    // Haus: Spirale aus schrumpfenden Kugeln
    const shell = new T.Group(); shell.position.set(0, 0.52, -0.14); body.add(shell); const big = this.add(shell, new T.SphereGeometry(0.44, 22, 16), c); big.scale.set(0.82, 1, 1);
    const spiral = []; for (let i = 0; i <= 46; i++) { const a = i * 0.34, r = 0.36 * (1 - i / 50); spiral.push([Math.cos(a) * r, Math.sin(a) * r]); }
    for (const sx of [-1, 1]) { const cu = new T.CatmullRomCurve3(spiral.map(([y, z]) => V(sx * 0.82 * Math.sqrt(Math.max(0.0, 0.205 - y * y - z * z)), y, z))); const m = new T.Mesh(new T.TubeGeometry(cu, 90, 0.035, 6), dark); shell.add(m); }
    const eyes = []; for (const sx of [-1, 1]) {
      const st = new T.Group(); st.position.set(sx * 0.13, 0.3, 0.5); st.rotation.set(0.28, 0, -sx * 0.22); body.add(st); this.add(st, new T.CylinderGeometry(0.045, 0.06, 0.42, 8), light, 0, 0.2);
      const e = this.add(st, new T.SphereGeometry(0.135, 14, 12), this.toon('#ffffff'), 0, 0.46); const pu = new T.Mesh(new T.SphereGeometry(0.075, 10, 8), this.flat(0x141a2e)); pu.position.set(-sx * 0.02, 0.02, 0.088); e.add(pu); const hl = new T.Mesh(new T.SphereGeometry(0.024, 6, 6), this.flat(0xffffff)); hl.position.set(0.025, 0.045, 0.15); e.add(hl); eyes.push([st, e]);
    }
    // Lächeln, auf die Körperform projiziert
    const ray = new T.Raycaster(), pts = []; foot.updateMatrixWorld(true); for (let i = -4; i <= 4; i++) { const x = i * 0.024; ray.set(V(x, 0.2 + 5 * x * x, 3), V(0, 0, -1)); const hit = ray.intersectObject(foot, false)[0]; if (hit) pts.push(hit.point.setZ(hit.point.z + 0.004)); }
    if (pts.length > 2) body.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, 0.015, 6), this.flat(INK)));
    // Erkennungszeichen der Rollen
    if (sn.role === 'tank') { this.add(shell, new T.CylinderGeometry(0.2, 0.17, 0.26, 14), this.toon('#ffffff'), 0, 0.5, 0); this.add(shell, new T.CylinderGeometry(0.175, 0.175, 0.05, 14), c, 0, 0.63, 0, 0); }
    if (sn.role === 'scout') { const b = this.add(shell, new T.ConeGeometry(0.13, 0.5, 10), this.toon('#ffffff'), 0, 0.12, -0.56); b.rotation.x = -1.9; const b2 = this.add(body, new T.TorusGeometry(0.21, 0.05, 8, 18), this.toon('#ffffff'), 0, 0.34, 0.42); b2.rotation.x = 1.2; }
    if (sn.role === 'mason') { const r = new T.Group(); r.position.set(0, 0.18, -0.68); body.add(r); const k = this.add(r, new T.CylinderGeometry(0.13, 0.13, 0.72, 14), this.toon('#ffffff')); k.rotation.z = Math.PI / 2; }
    if (window.Tracht) Tracht.dress(this, sn, shell, body, c);
    this.fuse(root, [body, foot, shell, ...eyes.flat()]); this.shade(root, MOVES); root.scale.setScalar(R.size * 1.12);
    let ring = null; if (sn === this.game.human || (this.game.crew && this.game.crew.includes(sn))) { ring = new T.Mesh(new T.RingGeometry(0.72, 0.8, 32), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; root.add(ring); }
    const gull = this.makeGull(s); return { ring, sn, root, body, gull, shell, eyes, foot, up: V(0, 1, 0), pos: V(...sn.p), q: new T.Quaternion(), ph: sn.id * 1.7 };
  }
  // Schnecke neu aufbauen, wenn Rolle oder eigene Schnecke wechselt
  redo(sn) { const i = this.game.snails.indexOf(sn), v = this.snails[i]; this.scene.remove(v.root, v.gull.o); for (const x of [v.root, v.gull.o]) x.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.snails[i] = this.makeSnail(this.scene, sn); }
  makeGull(s) {
    const o = new T.Group(), w = this.toon('#ffffff'), g = this.toon('#8fa3bf'), wings = []; o.visible = false; s.add(o); const b = this.add(o, new T.SphereGeometry(0.42, 18, 12), w); b.scale.set(0.8, 0.75, 1.5);
    this.add(o, new T.SphereGeometry(0.27, 16, 12), w, 0, 0.28, 0.66); this.add(o, new T.ConeGeometry(0.09, 0.4, 8), this.toon('#ffab1f'), 0, 0.24, 1.02).rotation.x = Math.PI / 2; this.add(o, new T.ConeGeometry(0.28, 0.6, 4), g, 0, 0.05, -0.82).rotation.x = -Math.PI / 2;
    for (const k of [-1, 1]) { const e = new T.Mesh(new T.SphereGeometry(0.05, 8, 6), this.flat(0x141a2e)); e.position.set(k * 0.17, 0.36, 0.82); o.add(e); const h = new T.Group(); h.position.set(k * 0.24, 0.14, 0.05); o.add(h); const p = this.add(h, new T.SphereGeometry(0.5, 14, 8), w, k * 0.75, 0); p.scale.set(1.7, 0.12, 0.62); const t = this.add(h, new T.SphereGeometry(0.24, 10, 8), g, k * 1.6, 0, -0.04); t.scale.set(1.4, 0.2, 0.7); wings.push([h, k]); this.add(o, new T.CylinderGeometry(0.03, 0.03, 0.4, 6), this.toon('#ffab1f'), k * 0.13, -0.42, 0, 0.015); }
    this.fuse(o, wings.map(w => w[0])); this.shade(o, MOVES); o.scale.setScalar(1.15); return { o, wings };
  }
  // Weggespült: hinaus aufs Meer treiben, von der Möwe gepackt werden, über der Basis fallen
  flight(v, dt, t) {
    const s = v.sn, b = this.game.W.bases[s.team], G = v.gull; if (!v.fly) { const a = Math.atan2(s.p[2] - Sim.MID, s.p[0] - Sim.MID); v.fly = { d: Math.max(6, s.port), from: V(Sim.MID + Math.cos(a) * 37.5, 0, Sim.MID + Math.sin(a) * 37.5), sea: V(Sim.MID + Math.cos(a) * 44, 0, Sim.MID + Math.sin(a) * 44), y: 0 }; }
    const f = v.fly, k = Math.max(0, f.d - s.port), T1 = 2.6, T2 = 4.2, drop = 0.7, top = V(b.x, b.y + 9, b.z), p = V(0, 0, 0), sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }; f.sea.y = this.seaY; let look = null, air = 0;
    if (k < T1) { p.copy(f.from).lerp(f.sea, sm(k / T1)); p.y = this.seaY + 0.1 * Math.sin(t * 5); }
    else if (k < T2) { p.copy(f.sea); p.y += 0.12 * Math.sin(t * 4); }
    else if (s.port > drop) { const q = sm((k - T2) / Math.max(1, f.d - drop - T2)); p.copy(f.sea).lerp(top, q); p.y = f.sea.y + (top.y - f.sea.y) * q + 16 * Math.sin(q * Math.PI); look = top.clone().sub(f.sea); air = 1; }
    else { const q = 1 - s.port / drop; p.copy(top); p.y = top.y + (b.y + 0.2 - top.y) * q * q; look = top.clone().sub(f.sea); }
    if (!f.on || v.pos.distanceTo(p) > 14) { f.on = true; v.pos.copy(p); } else v.pos.lerp(p, 1 - Math.exp(-9 * dt)); v.root.position.copy(v.pos); v.root.rotation.set(air ? 0.3 * Math.sin(t * 3) : 0.15 * Math.sin(t * 3), t * (air ? 0.4 : 1.6), air ? 0 : 0.35 * Math.sin(t * 2.3)); v.q.copy(v.root.quaternion); v.up.set(0, 1, 0);
    G.o.visible = k > T1 - 0.6; if (G.o.visible) { const c = v.pos.clone(); c.y += 1.55; if (k < T2) { const e = 1 - sm((k - T1 + 0.6) / (T2 - T1 + 0.6)); c.x += e * 14; c.y += e * 13; look = v.pos.clone().sub(c); } else if (s.port <= drop) { const e = 1 - s.port / drop; c.copy(top); c.y += 1.6 + e * 3; c.addScaledVector(look.clone().normalize(), e * 6); }
      G.o.position.copy(c); look.y = 0; if (look.lengthSq() > 0.01) { G.o.rotation.set(0, Math.atan2(look.x, look.z), 0); } G.wings.forEach(([h, w]) => { h.rotation.z = w * (0.15 + 0.6 * Math.sin(t * 9)); }); }
    v.eyes.forEach(([st, e]) => { st.scale.setScalar(1); st.rotation.x = 0.28 + 0.3 * Math.sin(t * 6); e.scale.y = 1; }); v.foot.scale.setScalar(1); v.shell.rotation.set(0, 0, 0); v.shell.scale.setScalar(0.86); v.body.scale.setScalar(1); v.hd = 0;
  }
  makeDrops(s) { this.dN = 260; this.dI = 0; this.drops = Array.from({ length: this.dN }, () => ({ p: V(0, -99, 0), v: V(0, 0, 0), l: 0, s: 1 })); const m = this.dMesh = new T.InstancedMesh(new T.SphereGeometry(0.11, 8, 6), this.toon('#ffffff'), this.dN); m.frustumCulled = false; for (let i = 0; i < this.dN; i++) m.setColorAt(i, C('#fff')); s.add(m); }
  splash(p, n, team, k, pw = 1) { const c = C(typeof team === 'number' ? COL[team] : team); for (let i = 0; i < k; i++) { const j = this.dI = (this.dI + 1) % this.dN, d = this.drops[j]; d.p.set(...p); d.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3.4 * pw).addScaledVector(n, 2.6 * pw); d.l = 0.6 + Math.random() * 0.4; d.s = 0.5 + Math.random(); this.dMesh.setColorAt(j, c); } this.dMesh.instanceColor.needsUpdate = true; }
  makeRain(s) {
    const n = 1500, a = new Float32Array(n * 6); this.rp = Array.from({ length: n }, () => [Math.random() * 44 - 22, Math.random() * 24, Math.random() * 44 - 22]); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
    this.rain = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xd9f1ff, transparent: true, opacity: 0.7 })); this.rain.frustumCulled = false; this.rain.visible = false; s.add(this.rain);
  }

  // ---------- Zeitraffer ----------
  startFilm(p) { this.film = p; p.owner = this.goals.map(() => -1); p.kind = 'calm'; this.mode = 'film'; for (let f = 0; f < this.game.W.nF; f++) this.put(f); }
  showFilm(to) { const p = this.film, d = new Set(), s = p.seek(to, f => d.add(f)); for (const f of d) this.put(f); if (s) { p.pi = s.pi; p.owner = s.own; p.kind = Sim.PHASES[s.pi] ? Sim.PHASES[s.pi].kind : 'calm'; } return s; }
  stopFilm() { if (!this.film) return; this.film = null; for (let f = 0; f < this.game.W.nF; f++) this.put(f); }

  // ---------- Kamera ----------
  look(dx, dy) { this.fwd.applyAxisAngle(this.up, -dx); this.pitch = Math.max(-0.05, Math.min(1.35, this.pitch + dy)); this.lookT = 1.6; }
  // Richtung aus Tasten: relativ zur Kamera, auf die Fläche unter der Schnecke gedreht
  wish(f, r) {
    if (!f && !r) return null; const right = this.fwd.clone().cross(this.up), w = this.fwd.clone().multiplyScalar(f).addScaledVector(right, r).normalize();
    const f0 = this.game.human.face, b = this.ride(f0); w.applyQuaternion(new T.Quaternion().setFromUnitVectors(this.up, this.normal(f0))); if (b) w.applyQuaternion(b.turn.clone().invert()); return [w.x, w.y, w.z];
  }
  // Bewegliche Bauteile der Hauptkampagne: Ihre Lage wird wie die der Schnecken zwischen den Schritten gemischt
  carry() {
    const W = this.game.W, AX = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)]; this.rides.forEach((g, i) => {
      const b = W.bodies[i], p = b.pose, l = b.last || p, k = this.mix < 1 ? this.mix : 1, a = Math.abs(p.a - l.a) < 1 ? l.a + (p.a - l.a) * k : p.a, q = new T.Quaternion().setFromAxisAngle(AX[b.ax], a * Math.PI / 2), d = p.d.map((v, j) => l.d[j] + (v - l.d[j]) * k + b.piv[j]);
      const o = V(...b.piv).add(V(...b.park)).negate().applyQuaternion(q); g.spun = g.turn ? q.clone().multiply(g.turn.clone().invert()) : new T.Quaternion(); g.step = g.turn ? g.matrix.clone().invert() : null; g.turn = q; g.matrix.compose(V(o.x + d[0], o.y + d[1], o.z + d[2]), q, V(1, 1, 1)); if (g.step) g.step.premultiply(g.matrix); g.matrixWorldNeedsUpdate = true; if (g.inv) g.inv.copy(g.matrix).invert(); g.dy = d[1] - b.piv[1] - b.park[1];
    });
  }
  ride(f) { const W = this.game.W; return W.bodyOf ? this.rides[W.bodyOf[f]] : undefined; }
  normal(f) { const n = dirV[this.game.W.dir[f]], b = this.ride(f); return b ? n.clone().applyQuaternion(b.turn) : n; }
  heading(s) { const h = V(...s.h), b = this.ride(s.face); return b ? h.applyQuaternion(b.turn) : h; }
  // Boden unter der Schnecke. Die Regeln rechnen in festen Schritten; dazwischen wird die Lage gemischt, sonst ruckelt es
  ground(s) {
    const a = this.under(s.face, s.p), k = this.mix, l = s.last; if (!(k < 1) || !l) return a;
    const b = this.under(l[0], [l[1], l[2], l[3]]); if (b[0].distanceTo(a[0]) > 0.6) return a; a[0].lerpVectors(b[0], a[0], k); a[1].lerpVectors(b[1], a[1], k).normalize(); return a;
  }
  under(face, p) { const W = this.game.W, [u, v] = W.uv(face, p), o = W.surf(face, u, v, this.o6 = this.o6 || [0, 0, 0, 0, 0, 0]); const P = V(o[0], o[1], o[2]), n = V(o[3], o[4], o[5]), b = this.ride(face); if (b) { P.applyMatrix4(b.matrix); n.applyQuaternion(b.turn); } return [P, n]; }
  follow(dt, snap) {
    const h = this.game.human, on = this.ride(h.face); if (on && !snap) { if (on.step) this.at.applyMatrix4(on.step); this.up.applyQuaternion(on.spun); this.fwd.applyQuaternion(on.spun); } // dreht sich das Bauteil, dreht sich die Kamera mit
    const [hp, n] = this.ground(h), q = new T.Quaternion().setFromUnitVectors(this.up, n), k = snap ? 1 : 1 - Math.exp(-4.5 * dt);
    const st = new T.Quaternion().slerp(q, k); this.up.applyQuaternion(st).normalize(); this.fwd.applyQuaternion(st); this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize();
    this.lookT = Math.max(0, (this.lookT || 0) - dt);
    if (h.moving && !this.lookT) { const d = this.heading(h).applyQuaternion(new T.Quaternion().setFromUnitVectors(this.normal(h.face), this.up)); const a = Math.atan2(this.fwd.clone().cross(d).dot(this.up), this.fwd.dot(d)); if (Math.abs(a) < 2.5) this.fwd.applyAxisAngle(this.up, a * (1 - Math.exp(-(this.touch ? 2 : 1.3) * dt))); }
    const tgt = hp.addScaledVector(this.up, 0.9); if (snap || this.at.distanceTo(tgt) > 12) this.at.copy(tgt); else this.at.lerp(tgt, 1 - Math.exp(-14 * dt));
    const dir = this.fwd.clone().multiplyScalar(-Math.cos(this.pitch)).addScaledVector(this.up, Math.sin(this.pitch));
    // etwas näher heran, wenn eine Mauer im Weg ist; den Rest erledigt das Sichtloch
    let d = 1; for (; d < this.dist; d += 0.25) { const p = this.at.clone().addScaledVector(dir, d); if ((this.game.W.wall || this.game.W.solid)(Math.round(p.x), Math.floor(p.y), Math.round(p.z))) break; }
    const want = Math.max(Math.min(this.dist, 2.8), Math.min(this.dist, d - 0.3)); this.cd = snap || !this.cd ? want : this.cd + (want - this.cd) * (1 - Math.exp(-(want < this.cd ? 9 : 3) * dt));
    this.cam.position.copy(this.at).addScaledVector(dir, this.cd); this.cam.up.copy(this.up); this.cam.lookAt(this.at.clone().addScaledVector(this.up, 0.35));
  }
  orbitCam(dt, r, h, sp) { if (this.game.L) { r *= 0.62; h = 6 + (h - 5) * 0.62; } this.orbit += dt * sp; this.cam.up.set(0, 1, 0); const t = V(Sim.MID + Math.cos(this.orbit) * r, h, Sim.MID + Math.sin(this.orbit) * r); this.cam.position.copy(t); this.cam.lookAt(Sim.MID, this.mode === 'end' ? 7 - 15 * this.over : this.game.L ? 10 : 6, Sim.MID); }

  // ---------- Bild ----------
  update(dt) {
    const g = this.game, W = g.W, t = this.time += dt, U = this.U; U.uTime.value = t; this.seaMat.uniforms.t.value = t;
    if (g.over) g.animate(dt);
    const sy = this.film ? (Sim.PHASES[this.film.pi] && Sim.PHASES[this.film.pi].tide ? Sim.FLOOD : Sim.EBB) : g.over ? Sim.EBB : g.sea; this.seaY += (sy - this.seaY) * (1 - Math.exp(-(this.film ? 3 : 5) * dt)); this.sea.position.y = this.seaY + 0.03 * Math.sin(t * 1.1); U.uSea.value = this.seaY; this.seaMat.uniforms.sh.value = Math.min(1, Math.max(0, (this.seaY - 0.8) / 0.4));
    const fk = this.film && this.film.kind; // Wetter im Zeitraffer
    if (this.film) g.dirty.clear(); else if (g.dirty.size) { for (const f of g.dirty) this.put(f); g.dirty.clear(); }
    const wet = fk ? (fk === 'rain' ? 1 : 0) : !g.over && g.phase.kind === 'rain' ? 1 : !g.over && g.phase.id === 'light' ? 0.45 : 0; const al = g.alarm, pre = al ? Math.min(1, Math.max(0, 1 - g.left / g.warn) * 1.6) : 0, ease = 1 - Math.exp(-1.5 * dt); this.pRain = (this.pRain || 0) + ((al && al.kind === 'rain' ? pre : 0) - (this.pRain || 0)) * ease; this.pHeat = (this.pHeat || 0) + ((al && al.kind === 'heat' ? pre : 0) - (this.pHeat || 0)) * ease; // Wolken ziehen auf oder das Licht wird glühend
    this.rainAmt += (wet - this.rainAmt) * (1 - Math.exp(-1.6 * dt)); const ra = Math.max(this.rainAmt, this.pRain * 0.75);
    this.skyMat.uniforms.d.value = this.seaMat.uniforms.d.value = ra; this.sun.intensity = 2.1 - 1.3 * ra; this.hemi.intensity = 1.75 - 0.25 * ra; U.uWet.value = Math.max(0, this.rainAmt - 0.45); this.scene.fog.color.set('#bfe9f7').lerp(C('#75879b'), ra);
    this.hot = (this.hot || 0) + (((fk ? fk === 'heat' : !g.over && g.heat) ? 1 : 0) - (this.hot || 0)) * (1 - Math.exp(-1.8 * dt)); U.uHeat.value = this.hot; const ho = Math.max(this.hot, this.pHeat * (0.75 + 0.12 * Math.sin(t * 7))); this.skyMat.uniforms.o.value = ho; this.sun.color.set('#fff1d8').lerp(C('#ffe0a6'), ho); this.hemi.color.set('#ffffff').lerp(C('#fff0d6'), ho); this.sun.intensity += 0.5 * ho;
    this.carry(); for (const v of this.snails) { this.snailPose(v, dt, t); if (v.ring) v.ring.visible = v.sn === g.human; }
    if (this.mode === 'play') { const me = this.snails.find(v => v.sn === g.human); if (me && me.fly) { // Kamera begleitet den Flug
      const h = me.pos, b = W.bases[g.human.team], a = Math.atan2(h.z - b.z, h.x - b.x), want = V(h.x + Math.cos(a) * 9, h.y + 5.5, h.z + Math.sin(a) * 9); if (!this.flew) { this.at.copy(h); this.cam.position.copy(want); } this.at.lerp(h, 1 - Math.exp(-8 * dt)); this.cam.position.lerp(want, 1 - Math.exp(-2.5 * dt)); this.cam.up.set(0, 1, 0); this.up.set(0, 1, 0); this.cam.lookAt(this.at.x, this.at.y + 0.8, this.at.z); this.flew = true; }
      else { this.follow(dt, this.snap || this.flew); this.snap = this.flew = false; } } else if (this.mode === 'map') this.orbitCam(dt, 26 * Sim.K, 5 + 40 * Sim.K, 0.05); else if (this.mode === 'film') { this.orbit += dt * 0.07; this.cam.up.set(0, 1, 0); const cx = Math.cos(this.orbit), cz = Math.sin(this.orbit); this.cam.position.set(Sim.MID + cx * 30, 78, Sim.MID + cz * 30); this.cam.lookAt(Sim.MID + cx * 8, 0, Sim.MID + cz * 8); } else if (this.mode === 'end') { this.over = Math.min(1, this.over + dt / 5); const e = 1 - (1 - this.over) ** 3; this.orbitCam(dt, 14 + 24 * Sim.K * e, 15 + 24 * Sim.K * e, 0.13); } else this.orbitCam(dt, 31 * Sim.K, 5 + 19 * Sim.K, 0.06);
    U.uHole.value = this.mode === 'play' && !this.flew ? 1 : 0; if (g.human) { U.uPl.value.copy(this.under(g.human.face, g.human.p)[0]).addScaledVector(this.up, 0.5); U.uUp.value.copy(this.up); }
    for (const v of this.goals) { this.goalPose(v, dt, t); const b = this.rides[v.g.body]; if (b && v.mat.fill) { const R = v.mat.fill.uR.value; v.rim = v.rim || [R.x, R.y]; R.set(v.rim[0] + b.dy, v.rim[1] + b.dy); } }
    if (this.saga) this.saga.update(dt, t);
    for (const v of this.finds) { v.s += ((v.p.used ? 0 : 1) - v.s) * (1 - Math.exp(-9 * dt)); v.b.visible = v.s > 0.02; v.b.scale.setScalar(v.s); v.b.rotation.y = t * (v.k === 'pot' ? 0.6 : 1.6); v.b.position.y = v.k === 'pot' ? 0 : 0.08 * Math.sin(t * 2.4 + v.p.face); }
    // Objekte und andere Schnecken ausblenden, die direkt vor der Kamera stehen
    const cp = this.cam.position, hides = (p, h, r) => { if (this.mode !== 'play') return false; for (let i = 0; i < 9; i++) { const k = i * 0.09, x = cp.x + (this.at.x - cp.x) * k - p.x, y = cp.y + (this.at.y - cp.y) * k - p.y, z = cp.z + (this.at.z - cp.z) * k - p.z; if (y > -r && y < h && x * x + z * z < r * r) return true; } return false; };
    for (const [o, h, r] of this.block) o.visible = !hides(o.position, h, r); for (const v of this.goals) { const b = this.rides[v.g.body]; if (b) v.o.visible = !hides(v.o.position.clone().applyMatrix4(b.matrix), v.h, 1.75); } for (const v of this.goals) if (v.bomb && (v.face < 0 || this.film)) v.o.visible = false;
    for (const v of this.snails) v.root.visible = this.mode !== 'film' && (v.sn === g.human || !hides(v.root.position, 0.7, 0.7));
    this.flags.forEach(f => { const p = f.geometry.attributes.position; if (!p) return; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 3 - t * 5) * 0.12 * p.getX(i)); p.needsUpdate = true; });
    const m = new T.Matrix4(), q0 = new T.Quaternion(); this.drops.forEach((d, i) => { if (d.l > 0) { d.l -= dt; d.v.y -= 9 * dt; d.p.addScaledVector(d.v, dt); } const s = d.l > 0 ? d.s * Math.min(1, d.l * 3) : 0; m.compose(d.p, q0, V(s, s, s)); this.dMesh.setMatrixAt(i, m); }); this.dMesh.instanceMatrix.needsUpdate = true;
    const raining = fk ? fk === 'rain' : !g.over && g.phase.kind === 'rain'; this.rain.visible = raining;
    if (raining) { const a = this.rain.geometry.attributes.position, c = this.mode === 'play' ? this.at : V(Sim.MID, 11, Sim.MID); this.rp.forEach((p, i) => { p[1] -= 26 * dt; if (p[1] < 0) p[1] += 24; const x = c.x + p[0], y = c.y - 8 + p[1], z = c.z + p[2]; a.setXYZ(i * 2, x, y, z); a.setXYZ(i * 2 + 1, x + 0.05, y + 0.75, z); }); a.needsUpdate = true; }
    if (this.shake > 0) { this.shake -= dt; this.cam.position.add(V(Math.random() - 0.5, Math.random() - 0.5, 0).multiplyScalar(0.12 * this.shake)); }
  }
  snailPose(v, dt, t) {
    if (v.sn.gull && v.sn.port > 0 && !this.film) return this.flight(v, dt, t); if (v.fly) { v.fly = null; v.gull.o.visible = false; }
    const s = v.sn, [p, n] = this.ground(s), on = this.ride(s.face); if (on && on.step) { v.pos.applyMatrix4(on.step); v.up.applyQuaternion(on.spun); v.q.premultiply(on.spun); } v.up.lerp(n, 1 - Math.exp(-16 * dt)); if (v.up.lengthSq() < 0.05) v.up.copy(n); v.up.normalize();
    if (v.pos.distanceTo(p) > 2) v.pos.copy(p); else v.pos.lerp(p, 1 - Math.exp(-22 * dt)); v.root.position.copy(v.pos);
    const f = this.heading(s); f.addScaledVector(v.up, -f.dot(v.up)); if (f.lengthSq() < 0.01) f.set(0, 0, 1).addScaledVector(v.up, -v.up.z); f.normalize();
    const q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(v.up.clone().cross(f), v.up, f)); v.q.slerp(q, 1 - Math.exp(-10 * dt)); v.root.quaternion.copy(v.q);
    const hid = s.port > 0; v.mv = (v.mv || 0) + ((s.moving ? 1 : 0) - (v.mv || 0)) * (1 - Math.exp(-9 * dt)); v.ph += dt * (3 + 9 * v.mv * s.spd); v.hd = (v.hd || 0) + ((hid ? 1 : 0) - (v.hd || 0)) * (1 - Math.exp(-6 * dt));
    const w = Math.sin(v.ph) * (0.03 + 0.09 * v.mv), fl = s.tank / s.cap; v.body.scale.set(1 - w * 0.5, 1 + w * 0.4, 1 + w); v.foot.scale.setScalar(Math.max(0.15, 1 - 0.85 * v.hd)); v.foot.scale.x *= 0.88 + 0.14 * fl;
    const cry = s.distress && !hid; v.shell.scale.setScalar(0.84 + 0.2 * fl); v.shell.rotation.set(hid ? t * 5 : Math.sin(v.ph) * 0.05 * v.mv, 0, cry ? Math.sin(t * 22) * 0.1 : 0);
    v.eyes.forEach(([st, e], i) => { st.scale.setScalar(Math.max(0.01, 1 - v.hd)); st.rotation.x = 0.28 + Math.sin(v.ph * 0.5 + i) * 0.1 + (cry ? 0.6 : 0); e.scale.y = (t * 0.9 + s.id * 1.37) % 3.4 < 0.12 ? 0.12 : 1; });
    if (s.giving && Math.random() < dt * 26) this.splash([p.x + n.x * 0.5 + s.h[0] * 0.5, p.y + n.y * 0.6 + 0.3, p.z + n.z * 0.5 + s.h[2] * 0.5], n, s.team, 1, 0.9);
  }
  goalPose(v, dt, t) {
    if (v.boat) { v.boat.position.y = this.seaY - 0.07 + Math.sin(t * 1.3 + v.g.id) * 0.07; v.boat.rotation.z = Math.sin(t * 0.9 + v.g.id) * 0.05; v.mat.fill.uR.value.set(this.seaY - 0.12, this.seaY + 1.18); }
    if (v.bomb) {
      const g = v.g; if (this.film || g.face < 0) { v.o.visible = false; v.face = -1; return; } v.o.visible = true;
      if (v.face !== g.face) { v.face = g.face; const n = dirV[g.dir ?? 2], y = g.y + n.y * 0.72; v.o.position.set(g.x, g.y, g.z); v.o.quaternion.setFromUnitVectors(V(0, 1, 0), g.dir >= 0 ? n : V(0, 1, 0)); v.born = 0; v.shown.fill(0); v.mat.fill.uR.value.set(...(g.dir >= 0 ? [y - 0.62, y + 0.62] : [g.y + 0.1, g.y + 1.34])); }
      v.born = Math.min(1, v.born + dt * 1.6); const need = this.game.need(g), sum = v.shown.reduce((a, b) => a + b, 0) / need, S = v.mat.fill.uS.value; let y = 0; for (let i = 0; i < 4; i++) { v.shown[i] += (g.amt[i] - v.shown[i]) * (1 - Math.exp(-7 * dt)); y += v.shown[i] / need; v.mat.fill.uB.value[i].set(COL[i]); S.setComponent(i, y < 0.004 ? -1 : y); }
      const e = 1 - (1 - v.born) ** 3, k = e * (1 + Math.sin(t * (4 + 14 * sum)) * (0.03 + 0.07 * sum)); v.bomb.scale.setScalar(k); v.bomb.position.y = (1 - e) * 5; v.bomb.rotation.y = t * 0.5; v.spark.scale.setScalar(0.8 + 0.5 * Math.abs(Math.sin(t * 17))); v.ring.scale.setScalar(1 + 0.12 * Math.sin(t * 3)); return;
    }
    if (this.film) { const o = this.film.owner[v.g.id], c = v.mat.fill; c.uS.value.set(-1, -1, -1, -1); c.uB.value[4].set(o >= 0 ? COL[o] : '#f2f6ff'); if (v.sails) v.sails.forEach((m, i) => m.color.set(o >= 0 ? (i % 2 ? '#ffffff' : COL[o]) : '#ffffff')); if (v.beam) v.beam.visible = false; return; }
    const g = v.g, G = this.game, u = v.mat.fill, ph = G.phase ? G.phase.id : 'over', need = G.need(g), a = v.shown; for (let i = 0; i < 4; i++) a[i] += (g.amt[i] - a[i]) * (1 - Math.exp(-7 * dt));
    const B = u.uB.value, S = u.uS.value, own = g.owner, none = () => S.set(-1, -1, -1, -1); B[4].set(own >= 0 ? COL[own] : '#f2f6ff');
    const stack = sc => { let y = 0; for (let i = 0; i < 4; i++) { y += a[i] * sc; B[i].set(COL[i]); S.setComponent(i, y < 0.004 ? -1 : y); } }, sum = a.reduce((p, c) => p + c, 0);
    if (g.type === 'amph' && (ph === 'mix' || ph === 'build' || G.L)) { const [p, q] = g.pair, sm = Math.min(a[p], a[q]) / need, l = a[p] > a[q] ? p : q, y = sm + Math.abs(a[p] - a[q]) / need / 2; B[0].set(MIXC['' + p + q]); B[1].set(COL[l]); S.set(sm, y, y, y); if (y < 0.01) none(); }
    else if (g.type === 'amph') { stack(1 / Math.max(sum, 130)); if (g.done && own >= 0) none(); }
    else if (g.type === 'light') { stack(1 / (G.L ? 1 : 4) / need); if (G.over && own >= 0) none(); }
    else { const l = Sim.ALL.reduce((x, y) => a[y] > a[x] ? y : x, 0), y = a[l] / need; B[0].set(own === l ? MIXD[l] : COL[l]); S.set(y, y, y, y); if (y < 0.01) none(); }
    if (v.sails) v.sails.forEach((m, i) => m.color.set(own >= 0 ? (i % 2 ? '#ffffff' : COL[own]) : '#ffffff'));
    if (v.spin) v.spin.rotation.z -= dt * (own >= 0 ? 1.1 : 0.25);
    if (v.beam) { const on = v.beam.visible = !!((g.done && ph !== 'over') || (G.over && own >= 0) || (G.lightOk && ph !== 'final')); v.lamp.material.color.set(on ? '#ffe45c' : '#dfe9f5'); v.beam.rotation.y = t * 0.8; }
    v.bounce = Math.max(0, v.bounce - dt * 1.4); const b = Math.sin(v.bounce * 14) * v.bounce * 0.12; v.o.scale.set(1 - b, 1 + b * 1.6, 1 - b);
  }
  // ---------- Grafikstufe ----------
  level() { return LEVELS[this.quality] || AUTO[Math.min(this.q, AUTO.length - 1)]; }
  setQuality(k) { this.quality = LEVELS[k] ? k : 'auto'; this.q = 0; this.try = null; this.applyQuality(); }
  applyQuality() { const on = !!this.level()[1]; if (this.sun && this.sun.castShadow !== on) { this.sun.castShadow = on; this.still = false; }
    const spar = !!this.level()[2], L = this.cityMats || []; for (const m of L) if (!!(m.defines && 'SPAR' in m.defines) !== spar) { m.defines = spar ? { SPAR: '' } : {}; m.needsUpdate = true; this.lamps.forEach(l => { l.visible = !spar; }); } this.size(); }
  // Automatik: läuft das Spiel nicht flüssig, sinkt die Auflösung in kleinen Schritten. Hilft das nicht, liegt es nicht an der Grafikkarte, und alles bleibt scharf
  tuneSpeed(ms) {
    this.ms = (this.ms || 16) * 0.96 + ms * 0.04; if (this.quality !== 'auto' || this.time < 3 || (this.wait = (this.wait || 0) - ms) > 0) return; const slow = this.ms > 20.5, t = this.try;
    if (t && this.ms > t.ms * 0.93 && ++t.n >= 2) { this.q = t.q; this.try = null; this.wait = 3e5; this.applyQuality(); return; }
    if (t && this.ms <= t.ms * 0.93) this.try = null;
    if (!slow || this.q >= AUTO.length - 1 || (this.gpu > 0 && this.gpu < 9)) { if (!slow) this.try = null; return; }
    const px = this.ratio(), q = this.q; do this.q++; while (this.q < AUTO.length - 1 && this.ratio() >= px && this.level()[1]); // Stufen überspringen, die an diesem Bildschirm nichts ändern
    if (!this.try) this.try = { q, ms: this.ms, n: 0 }; this.wait = 2500; this.applyQuality();
  }
  // Schatten: Häuser und feste Ziele werden einmal gezeichnet und aufgehoben, jedes Bild kommen nur Schnecken, Boote und Flügel dazu
  keepShadows() {
    const r = this.r, sm = r.shadowMap, draw = sm.render, clear = r.clear, gl = r.getContext(), eye = new T.Camera(); sm.autoUpdate = false; let kept = null;
    r.domElement.addEventListener('webglcontextrestored', () => { kept = null; this.still = false; });
    sm.render = (lights, scene) => {
      if (!lights.length) return; const L = lights[0].shadow, fb = t => r.properties.get(t).__webglFramebuffer, pass = layer => { eye.layers.set(layer); sm.needsUpdate = true; draw.call(sm, lights, scene, eye); };
      const copy = (from, to) => { const w = L.mapSize.x, h = L.mapSize.y; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); };
      if (!this.still || !kept) {
        const hid = this.block.filter(([o]) => !o.visible && !this.goals.some(v => v.o === o && v.bomb)); hid.forEach(([o]) => { o.visible = true; }); pass(STILL); hid.forEach(([o]) => { o.visible = false; });
        if (!kept) { kept = new T.WebGLRenderTarget(L.mapSize.x, L.mapSize.y); } const old = r.getRenderTarget(); r.setRenderTarget(kept); const to = fb(kept); copy(fb(L.map), to); gl.bindFramebuffer(gl.FRAMEBUFFER, to); r.setRenderTarget(old); this.still = true;
      }
      r.clear = () => { const to = fb(L.map); copy(fb(kept), to); gl.bindFramebuffer(gl.FRAMEBUFFER, to); }; try { pass(MOVES); } finally { r.clear = clear; }
    };
  }
  // Rechenzeit der Grafikkarte, falls der Browser sie verrät
  gpuTimer() { const gl = this.r.getContext(); this.tx = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.tq = []; this.gpu = 0; const x = gl.getExtension('WEBGL_debug_renderer_info'); this.card = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); this.soft = /swiftshader|basic render|llvmpipe|softpipe/i.test(this.card); }
  render() {
    this.upload(); for (const [m, p, g, f] of this.city) m.geometry = p.geometry = m.position.distanceTo(this.cam.position) > (this.level()[2] ? -1 : 32) ? f : g; // ferne Rundungen mit weniger Dreiecken
    const x = this.tx, gl = this.r.getContext(), q = x && this.tq.length < 4 && (this.fn = (this.fn || 0) + 1) % 4 === 0 ? gl.createQuery() : null;
    while (this.tq.length && gl.getQueryParameter(this.tq[0], gl.QUERY_RESULT_AVAILABLE)) { const o = this.tq.shift(); if (!gl.getParameter(x.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(o, gl.QUERY_RESULT) / 1e6; this.gpu = this.gpu ? this.gpu * 0.85 + ms * 0.15 : ms; } gl.deleteQuery(o); }
    if (q) gl.beginQuery(x.TIME_ELAPSED_EXT, q); this.r.render(this.scene, this.cam); if (q) { gl.endQuery(x.TIME_ELAPSED_EXT); this.tq.push(q); }
  }
  // Bildschirmposition für die Wegweiser
  screen(x, y, z) { const p = V(x, y, z), c = p.clone().applyMatrix4(this.cam.matrixWorldInverse), b = c.z > 0; p.project(this.cam); if (b) { p.x *= -1; p.y *= -1; const l = Math.max(Math.abs(p.x), Math.abs(p.y), 0.01); p.x /= l / 2; p.y /= l / 2; } return [p.x, p.y, b]; }
}
window.View = View; window.COL = COL; window.MIXC = MIXC;
})();
