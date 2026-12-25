// Lässt Teams aus nur einer Rolle gegeneinander und gegen gemischte Teams spielen (4 Prozesse, etwa 0,8 s je Partie).
// node test/rollentest.js [RundenGegenGemischt] [RundenReineTeams] [Rollenwerte-JSON] [Regeln-JSON] [sim.js]; ONLY=scout testet nur eine Rolle
const {Worker,isMainThread,workerData,parentPort}=require('worker_threads');const R=['tank','scout','mason','all'],MIX=['tank','scout','mason'];
if(isMainThread){
 const [a=5,b=1,rj,rl,f=require('path').join(__dirname,'../sim.js')]=process.argv.slice(2);const jobs=[];
 for(let k=0;k<+a;k++)for(const r of (process.env.ONLY||R.join()).split(','))for(let t=0;t<3;t++){const c=[MIX,MIX,MIX].slice();c[t]=[r,r,r];jobs.push({c,run:k*7+t,A:r,t})}
 const per=[];for(const x of R)for(const y of R)for(const z of R)if(x!==y&&y!==z&&x!==z)per.push([x,y,z]);
 for(let k=0;k<+b;k++)per.forEach((p,i)=>jobs.push({c:p.map(r=>[r,r,r]),run:1000+k*31+i,B:p}));
 if(!process.env.ONLY)for(let k=0;k<+a;k++)jobs.push({c:[MIX,MIX,MIX],run:5000+k,M:1});
 let n=0,left=4;const out=[];const t0=Date.now();
 for(let w=0;w<4;w++){const W=new Worker(__filename,{workerData:{f,rj,rl}});W.on('message',m=>{if(m.r)out.push(m.r);const j=jobs[n++];if(j)W.postMessage(j);else{W.terminate();if(!--left)rep(out)}})}
 const mean=v=>v.reduce((p,c)=>p+c,0)/v.length,se=v=>{const m=mean(v);return Math.sqrt(mean(v.map(x=>(x-m)**2))/v.length)};
 function rep(o){console.log(f,rj||'',o.length,'Spiele',((Date.now()-t0)/1000|0)+'s');
  console.log('Rolle   | gegen Gemischt: Siege, Punkte relativ | reine Teams: Siege, Punkte rel. | fest port geliefert bemalt');
  for(const r of (process.env.ONLY||R.join()).split(',')){const A=o.filter(x=>x.A===r),w=A.map(x=>win(x.s,x.t)),q=A.map(x=>x.s[x.t]/((sum(x.s)-x.s[x.t])/2)*100);const B=o.filter(x=>x.B&&x.B.includes(r)),bw=B.map(x=>win(x.s,x.B.indexOf(r))),bq=B.map(x=>{const i=x.B.indexOf(r);return x.s[i]/(sum(x.s)/3)*100});const st=k=>mean(A.map(x=>x.st[x.t][k])).toFixed(1);
   console.log(r.padEnd(7),'|',(mean(w)*100).toFixed(0).padStart(3)+'%',mean(q).toFixed(0).padStart(4),'±'+se(q).toFixed(0),'|',(mean(bw)*100).toFixed(0).padStart(3)+'%',mean(bq).toFixed(0).padStart(4),'±'+se(bq).toFixed(0),'|',st('d'),st('p'),st('give'),st('cov'))}
  const M=o.filter(x=>x.M);if(M.length)console.log('Gemischt: Punkte',mean(M.map(x=>sum(x.s)/3)).toFixed(0),'Teams',[0,1,2].map(t=>mean(M.map(x=>x.s[t])).toFixed(0)).join('/'),'Koop',mean(M.map(x=>x.coop)).toFixed(2),'fest',mean(M.map(x=>x.stuck)).toFixed(0),'Rett',mean(M.map(x=>x.resc)).toFixed(0),'port',mean(M.map(x=>x.port)).toFixed(1),'bemalt%',mean(M.map(x=>x.cov)).toFixed(0));}
 const sum=s=>s[0]+s[1]+s[2],win=(s,t)=>{const m=Math.max(...s);return s[t]===m?1/s.filter(v=>v===m).length:0};
}else{
 const S=require(require('path').resolve(workerData.f));if(workerData.rj){const o=JSON.parse(workerData.rj);for(const k in o)Object.assign(S.ROLES[k],o[k])}const rules=workerData.rl?JSON.parse(workerData.rl):{};
 parentPort.on('message',j=>{const g=new S.Game({seed:7,run:j.run,team:-1,comp:j.c,rules});const st=[0,1,2].map(()=>({d:0,p:0,give:0,cov:0}));
  while(!g.over){const T=g.snails.map(s=>s.tank);g.step(1/30);for(const e of g.events){if(e.type==='distress')st[e.s.team].d++;if(e.type==='ported')st[e.s.team].p++}g.events.length=0;for(const s of g.snails)if(s.giving===1)st[s.team].give+=1/30*18}
  st.forEach((x,i)=>x.cov=g.total[i]);parentPort.postMessage({r:{...j,s:g.score,st,coop:g.stats.coop,stuck:g.stats.stuck,resc:g.stats.rescue,port:g.stats.port,cov:(g.total[0]+g.total[1]+g.total[2])/g.W.nF*100}})});parentPort.postMessage({});
}
