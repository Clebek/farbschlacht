const fs=require('fs');require('../sim.js');const Net=require('../net.js');
let T=0;const clock=()=>T;
const seedr=(s=>()=>{s=s*16807%2147483647;return s/2147483647})(42);
const LAT=+process.env.LAT||60,JIT=+process.env.JIT||30,LOSS=+(process.env.LOSS??0.03);
const nodes=[];let q=[];const size={};let maxsz=0;
function link(id){const m=new Map();let sq=0;const L={id,m,up:true,peers:()=>m,set(d){const s=JSON.stringify(d);size[id]=(size[id]||0)+s.length;if(d.h)maxsz=Math.max(maxsz,s.length);sq++;for(const o of nodes)if(o.link!==L&&o.link.up&&L.up&&seedr()>LOSS)q.push({at:T+LAT+seedr()*JIT,to:o.link,from:id,s,sq})}};return L}
function pump(){const r=[];for(const p of q)if(p.at<=T){const c=p.to.m.get(p.from);if(!c||c.sq<p.sq){p.to.m.set(p.from,{data:JSON.parse(p.s),at:T,rx:p.sq,sq:p.sq})}}else r.push(p);q=r}
function add(id,team,role){const l=link(id);const m=new Net.Match(l,{name:'N-'+id,team,role},clock);const n={id,link:l,m,dir:0,t:0,dist:0};nodes.push(n);return n}
function bot(n,dt){const m=n.m,s=m.snail,G=m.game;if(!s||!G||G.over)return;n.t-=dt;const W=G.W,D=Sim.DIRS,T0=Sim.TANG[W.dir[s.face]];if(n.t<=0||s.blocked>0.3){n.t=(process.env.STR?4:.6)+seedr()*1.5;n.a=seedr()*6.28;n.act=seedr()<.3;n.th=seedr()<.25;if(s.tank<3&&!s.lk&&seedr()<.4){seedr()<.5?m.help():m.port()}n.stop=s.tank<1&&!s.lk}
 const home=s.tank<8&&s.lk;if(home&&n.t2!==(T/500|0)){n.t2=T/500|0;const p=G.plan(s,f=>W.base[f]===s.team,3);if(p&&p.length>1){const f=p[1];n.w=[0,1,2].map(i=>W.c[f*3+i]-s.p[i])}}
 const a=D[T0[0]],b=D[T0[2]];s.wish=n.stop?null:home&&n.w?n.w:[0,1,2].map(i=>a[i]*Math.cos(n.a)+b[i]*Math.sin(n.a));s.act=!!n.act;s.thick=!!n.th}
function diff(A,B){let d=0,p=0;for(let i=0;i<A.amt.length;i++){const x=A.amt[i]>>7?A.own[i]+1:0,y=B.amt[i]>>7?B.own[i]+1:0;if(x||y)p++;if(x!==y)d++}return d+'/'+p}
function run(sec,each){for(let i=0;i<sec*60;i++){T+=1000/60;pump();for(const n of nodes)if(n.link.up&&!n.off){if(n.m.game)bot(n,1/60);const s=n.m.snail,p=s&&s.p.slice();n.m.step(1/60);if(s&&p&&s===n.m.snail){const d=Math.hypot(...p.map((v,i)=>v-s.p[i]));if(d>.6)n.jumps=(n.jumps||0)+1}if(n.m.game){for(const e of n.m.game.events)(n.ev??={})[e.type]=(n.ev[e.type]||0)+1;n.m.game.events.length=0;n.m.game.dirty.clear()}}each&&each(i)}}
const rep=t=>{const h=nodes.find(n=>n.m.role==='host'&&!n.off&&n.link.up);console.log('--',t,'host',nodes.filter(n=>n.m.role==='host'&&n.link.up&&!n.off).map(n=>n.id).join(),'phase',h&&h.m.game.phase?.id,'t',h&&h.m.game.t.toFixed(1),'seats',h&&h.m.game.snails.map(s=>(s.peer||'-')+(s.human?'*':'')).join(' '));for(const n of nodes)if(n.m.game&&n!==h&&n.link.up)console.log('  ',n.id,n.m.role,n.off?'(hidden)':'','diff',h?diff(h.m.game,n.m.game):'','warps',n.m.stats.warp,'jumps',n.jumps||0,'pend',n.m.pend,'rtt',Math.round(n.m.rtt),'want',n.m.want?.size,'delay',n.m.jit?.toFixed(3),'score',n.m.game.score.join(),h&&h.m.game.score.join(),'Ziele ungleich',h?h.m.game.W.goals.filter((g,i)=>{const o=n.m.game.W.goals[i];return o.owner!==g.owner||o.face!==g.face||o.done!==g.done}).length:'')};
module.exports={nodes,add,run,rep,size,link,get T(){return T},get maxsz(){return maxsz}};
if(require.main===module){
const A=add('aaa',0,'all'),B=add('bbb',1,'scout'),C=add('ccc',1,'tank');
run(1);A.m.start({teamSize:3,map:process.env.KARTE});const j=n=>{const r=n.m.running();if(r){n.m.join(r);n.m.t0=T}else console.log('no match',n.id)};run(.5);j(B);j(C);
let t0=T,s0={...size};run(10);rep('10s');run(20);rep('30s');console.log('host kB/s',((size.aaa-(s0.aaa||0))/((T-t0)/1000)/1024).toFixed(1),'client',((size.bbb-(s0.bbb||0))/((T-t0)/1000)/1024).toFixed(1),'max packet',maxsz);
const D=add('ddd',2,'mason');run(1);j(D);let t=T;run(1);console.log('late want',D.m.want.size);for(let k=0;k<20&&(D.m.want.size||T-t<1500);k++){run(.5);console.log(D.m.want.size,diff(A.m.game,D.m.game))};console.log('late sync ms',T-t);rep('late join');
run(40);rep('mix');A.m.hide(true);run(.1);A.off=true;run(4);rep('host hidden');run(5);A.off=false;A.m.hide(false);run(4);rep('host back');
const h=nodes.find(n=>n.m.role==='host');h.link.up=false;for(const n of nodes)setTimeout(()=>0);run(3);for(const n of nodes)n.link.m.delete(h.id);run(3);rep('host '+h.id+' crashed');
const h2=nodes.find(n=>n.m.role==='host'&&n.link.up);h2.m.leave();run(5);rep('host '+h2.id+' left');
for(let i=0;i<12;i++){run(20);rep('+'+(i+1)*20)}
console.log(JSON.stringify(nodes.map(n=>n.m.why)));
}
