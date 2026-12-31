const exampleCell={"x":160,"y":245,"z":8,"kx":32,"ky":14,"kz":1.05,"rho":2150,"cp":1200,"cuPos":76,"cuW":33,"cuL":23,"cuD":0.26,"cuK":400,"cuRho":8960,"cuCp":385,"cuE":1.72,"alPos":21,"alW":35,"alL":35,"alD":0.17,"alK":238,"alRho":2700,"alCp":900,"alE":2.65};
const isExample=c=>Object.keys(exampleCell).every(k=>c[k]===exampleCell[k]);
importScripts('browser_basis.js');
let cached;
async function file(name){
 const res=await fetch(name);if(!res.ok)throw Error('无法读取 '+name);
 return res.arrayBuffer()
}
async function get(order,cell,id,estimate){
 const key=JSON.stringify([order,cell||null]);
 if(estimate&&cell&&cached?.key!==key)return get(order,null,id,false);
 if(cached?.key===key){if(cell&&!estimate)postMessage({id,metric:{memory:true}});return cached}
 let data,metric;
 if(cell){
  ({data,metric}=await buildBasis(order,cell,id));
  postMessage({id,metric})
 }
 const [wasm,u,sign]=await Promise.all([file('kernel'+order+'.wasm'),file('udds.bin'),file('signed.bin')]);
 if(!data)data=await file('cell'+order+'.bin');
 const s=(await WebAssembly.instantiate(wasm)).instance.exports;
 if(data.byteLength!==s.bytes())throw Error('模型阶数与文件不匹配');
 new Uint8Array(s.memory.buffer,s.input(),data.byteLength).set(new Uint8Array(data));
 return cached={key,order,s,sign:new Float64Array(sign),udds:new Float64Array(u),q:new Float64Array(s.memory.buffer,s.stage(),261),field:new Float64Array(s.memory.buffer,s.output(),20*623)}
}
function indexAt(rows,t){
 let l=0,r=rows.length;
 while(r-l>1){const m=(l+r)>>1;if(rows[m][0]<=t)l=m;else r=m}
 return l
}
// Integrate I^2 exactly for each piecewise-linear segment in the thermal step.
function meanSquare(rows,start,hold){
 let j=indexAt(rows,start),sum=0,t=start,end=t+.5;
 while(t<end){
  const [t0,i0]=rows[j],b=rows[j+1];
  if(!b)break;
  const until=Math.min(end,b[0]),slope=hold?0:(b[1]-i0)/(b[0]-t0);
  const a=i0+slope*(t-t0),c=i0+slope*(until-t0);
  sum+=(a*a+a*c+c*c)*(until-t)/3;
  t=until;j++
 }
 return sum*2
}

// SOC in percent, temperature in °C. Only clamp the lookup argument.
function ev(t,z,T,status){
 const {x,y,a}=t;
 if(z<x[0]||z>x[x.length-1]||y.length>1&&(T<y[0]||T>y[y.length-1]))status.clamp=true;
 function pos(u,v){
  let l=0,r=u.length-1;
  while(r-l>1){const k=(l+r)>>1;if(v<u[k])r=k;else l=k}
  return l
 }
 const i=pos(x,z),j=pos(y,T),u=Math.max(0,Math.min(1,(z-x[i])/(x[i+1]-x[i])));
 const lo=a[i][j]+u*(a[i+1][j]-a[i][j]);
 if(y.length===1)return lo;
 const v=Math.max(0,Math.min(1,(T-y[j])/(y[j+1]-y[j])));
 return lo+v*(a[i][j+1]+u*(a[i+1][j+1]-a[i][j+1])-lo)
}
function coupled(model,p){
 const {s,sign,q}=model,{heat:h,n,load,current,hold}=p;
 const old=new Float64Array(n),out=new Float64Array(n*8);
 const status={clamp:false,cut:null},gamma=1-Math.SQRT1_2;
 let z,begin,avg,dis,chg,first;
 function reset(){
  z=h.z;old.fill(p.t0);first=true;status.clamp=false;status.cut=null;
  begin=z;avg=dis=chg=0
 }
 // A linear segment is split at zero and at the first SOC limit.
 function part(a,b,d,t){
  if(status.cut!==null||d<=0)return;
  if(a*b<0){
   const w=d*a/(a-b);part(a,0,w,t);part(0,b,d-w,t+w);return
  }
  const pos=a+b>=0,lim=pos?h.min:h.max;
  let charge=(a+b)*d/2;
  if(charge!==0&&Math.abs(charge)>=Math.abs((z-lim)*36*h.ah)-1e-11){
   charge=(z-lim)*36*h.ah;
   const last=Math.sqrt(Math.max(0,a*a+2*(b-a)*charge/d));
   b=pos?last:-last;d=charge===0?0:2*charge/(a+b);
   status.cut=t+d;z=lim
  }else z-=charge/(36*h.ah);
  avg+=charge*2;
  const m=(a*a+a*b+b*b)*d*2/3;
  if(pos)dis+=m;else chg+=m
 }
 function interval(k){
  const start=k*.5,end=start+.5;
  begin=z;avg=dis=chg=0;
  if(status.cut!==null)return;
  if(load===3){
   let j=indexAt(current,start),t=start;
   while(t<end&&j+1<current.length){
    const [ta,a]=current[j],[tb,b]=current[++j],v=Math.min(end,tb);
    const r=hold?0:(b-a)/(tb-ta);part(a+r*(t-ta),a+r*(v-ta),v-t,t);t=v
   }
  }else if(load===2){
   // Same endpoint quadrature as the archived 1 s UDDS heat input.
   const j=Math.floor(k/2)%600;
   part(sign[j],sign[j],.25,start);part(sign[j+1],sign[j+1],.25,start+.25)
  }else{
   const I=p.rate*h.ah;
   if(load===1){
    const a=I*.5*(1-Math.tanh((start+.5*gamma-300)/5)),b=I*.5*(1-Math.tanh((end-300)/5));
    part(a,a,.5*(1-gamma),start);part(b,b,.5*gamma,start+.5*(1-gamma))
   }else part(I,I,.5,start)
  }
 }
 function source(k){
  interval(k);
  const mean=new Float64Array(s.memory.buffer,s.means(),n),soc=(z+begin)/2;
  q[20]=dis+chg;
  for(let i=0;i<n;i++){
   // Extrapolate the body mean to the midpoint, never extrapolate the tables.
   const T=mean[i]+(first?0:.5*(mean[i]-old[i]));old[i]=mean[i];
   const R=ev(h.R,soc,T,status),Rc=h.Rc?ev(h.Rc,soc,T,status):R;
   const tab=q[20]*h.tabR,irr=(R*dis+Rc*chg)*.001-(h.inclusive?tab:0);
   const rev=h.E?-avg*(T+273.15)*ev(h.E,soc,T,status)*.001:0;
   q[i]=irr+rev;
   const o=8*i;
   out[o]=z;out[o+2]=avg<0?Rc:R;out[o+3]=avg;out[o+4]=irr;out[o+5]=rev;out[o+6]=tab;out[o+7]=q[i]+tab
  }
  first=false
 }
 function snapshot(){
  const mean=new Float64Array(s.memory.buffer,s.means(),n);
  for(let i=0;i<n;i++){
   const o=8*i;out[o+1]=mean[i];
   if(first){out[o]=z;out[o+2]=ev(h.R,z,mean[i],status);out.fill(0,o+3,o+8)}
   else out[o+2]=ev(out[o+3]<0&&h.Rc?h.Rc:h.R,z,mean[i],status)
  }
  return out
 }
 return {reset,source,snapshot,status}
}

function system(model,p){
 const {s,udds,q,field}=model,{n,mode,tf,t0,load,rate,ha,hb,hp,duration}=p;
 const faces=mode===4?Array.from({length:n},(_,i)=>p.faces[i+1]||p.faces[0]):null;
 const steps=duration*2,frames=Math.min(300,steps);
 const times=Array.from({length:frames+1},(_,j)=>Math.round(j*steps/frames)/2);
 const qh=21,qt=141,heat=p.heat||{kind:'ref'};
 const et=heat.kind==="et"?coupled(model,p):null;
 let i2;
 // Integrate the imported net powers and optional current over each 0.5 s interval.
 // Piecewise-linear power uses a trapezoid; I² is integrated analytically.
 function watts(start){
  const {rows,hold,withI,tabR}=heat,first=withI?2:1,cols=rows[0].length-first;
  let pos=indexAt(rows,start),t=start;
  q.fill(0,0,21);
  while(t<start+.5&&pos+1<rows.length){
   const a=rows[pos],b=rows[pos+1],end=Math.min(b[0],start+.5),dt=b[0]-a[0];
   const u=hold?0:(t-a[0])/dt,v=hold?0:(end-a[0])/dt,weight=(end-t)*2;
   if(withI){
    const ia=a[1]+u*(b[1]-a[1]),ib=a[1]+v*(b[1]-a[1]);
    q[20]+=weight*(ia*ia+ia*ib+ib*ib)/3
   }
   for(let i=0;i<cols;i++){
    const j=first+i;q[i]+=weight*(a[j]+(b[j]-a[j])*(u+v)*.5)
   }
   pos++;t=end
  }
  if(cols===1)q.fill(q[0],1,n);
  if(withI)for(let i=0;i<n;i++)q[i]-=q[20]*tabR
 }
 function inputs(step,odd,init=false){
  const t=(step+(odd?1:.2928932188134525))*.5;
  if(et){if(!odd&&!init)et.source(step)}else if(heat.kind==='power'){
   if(!odd)watts(step*.5)
  }else{
   const j=(Math.floor(step/2)%600)*4;
   const r=load===1?.5*(1-Math.tanh((t-300)/5)):1;
   if(load===2)i2=udds[j+3];
   else if(load===3){if(!odd)i2=meanSquare(p.current,step*.5,p.hold)}
   else i2=((heat.kind==='ohm'?heat.ah:20)*rate*r)**2;
   q[20]=i2;
   if(heat.kind==='ohm'){
    q.fill(i2*(heat.mohm*.001-(heat.inclusive?heat.tabR:0)),0,n)
   }else{
    const power=load===3?i2/6400:rate*rate*r/16;
    for(let i=0;i<n;i++){
     const id=i===n-1&&n%3===1?2:i%3;
     q[i]=load===2?udds[j+id]:(id===0?9:id===1?13:11)*power
    }
   }
  }
  if(faces){
   for(let i=0;i<n;i++)for(let k=0;k<6;k++){
    const cfg=faces[i][k],rows=cfg.rows;
    let h=cfg.h,T=cfg.temp;
    if(rows){
     const j=indexAt(rows,t),a=rows[j],b=rows[j+1];
     const w=b&&!cfg.hold?(t-a[0])/(b[0]-a[0]):0;
     h=w?a[1]+w*(b[1]-a[1]):a[1];T=w?a[2]+w*(b[2]-a[2]):a[2]
    }
    const idx=i*6+k;q[qh+idx]=h;q[qt+idx]=h*(T-t0)
   }
   return
  }
  const u=Math.sin(t*Math.PI/120),v=Math.cos(t*Math.PI/150);
  const r=.5*(1+Math.tanh((t-120)/10))-(1+Math.tanh((t-360)/10));
  const plate=mode===3?hp*(tf-t0)*.5*(1-Math.cos(Math.PI*Math.min(t/60,1))):0;
  for(let i=0;i<n;i++){
   let j=qh+i*6;
   q[j]=mode===3?hp:14.00636465;q[j+1]=18.42607871;q[j+2]=5.521682405;q[j+3]=1.649662155;
   q[qt+i*6]=plate;
   for(let k=0;k<2;k++){
    const gap=i+k-1,idx=i*6+4+k;
    let h=1,T=0;
    if(gap>=0&&gap<n-1){
     const b=gap%2;h=b?hb:ha;T=mode===3?0:tf-t0;
     if(mode===1){h+=h*(b?v:u)*(k?(b?.2:.3):(b?-.3:-.2));if(k===1-b)T+=b?-2*v:2*u}
     if(mode===2)h+=h*r*(k?.6:-.6)
    }
    q[qh+idx]=h;q[qt+idx]=h*T
   }
  }
 }
 function start(){q.fill(0);et?.reset();inputs(0,0,true);if(!s.init(n,t0))throw Error('模组装配失败')}
 function step(k){inputs(k,0);s.step(0);inputs(k,1);s.step(1)}
 const values=field.subarray(0,n*623);
 function record(){if(!s.record())throw Error('数值异常，请检查参数');return values}
 return {steps,frames,times,start,step,record,et}
}
function predict(model,p){
 const {steps,frames,start,step,record}=system(model,p);
 const now=()=>performance.now();
 let t=now();start();const assembly=now()-t;
 step(0);record();
 const L=Math.max(2,Math.min(24,Math.floor(120000/(p.n*p.order*p.order))));
 const t1=now();for(let j=0;j<3;j++)for(let k=0;k<L;k++)step(Math.min(steps-1,Math.floor((j+.35)*steps/3)+k));
 const t2=now();for(let k=0;k<6;k++)record();
 const ms=assembly+Math.max(.1,t2-t1)*steps/(3*L)+Math.max(.1,now()-t2)*(frames+1)/6;
 return Math.max(1,ms)
}
function run(model,p,id){
 const t=performance.now();
 const {steps,frames,times,start,step,record,et}=system(model,p);
 const electro=et?new Float64Array(8*p.n*(frames+1)):null;
 const size=p.n*623,Y=new Float64Array((frames+1)*size),series=[];
 start();Y.set(record());if(et)electro.set(et.snapshot());
 let f=1,last=t;
 for(let i=0;i<steps;i++){
  step(i);
  if(i+1===times[f]*2){Y.set(record(),size*f);if(et)electro.set(et.snapshot(),8*p.n*f);f++}
  if(i%4===0&&performance.now()-last>220){postMessage({id,progress:(i+1)/steps});last=performance.now()}
 }
 const ms=performance.now()-t;
 for(let j=0;j<=frames;j++){
  const off=j*size;let hi=-Infinity,lo=Infinity,avg=0,point=0;
  for(let k=0;k<size;k++){
   const val=Y[off+k];if(val>hi){hi=val;point=k}if(val<lo)lo=val;avg+=val
  }
  series.push({hi,lo,diff:hi-lo,avg:avg/size,id:point})
 }
 postMessage({id,Y,times,series,ms,p,electro,status:et?.status},electro?[Y.buffer,electro.buffer]:[Y.buffer])
}
let queue=Promise.resolve();
onmessage=e=>{
 const {id,p,estimate}=e.data;
 queue=queue.then(async()=>{
  const model=await get(p.order,p.cell,id,estimate);
  if(estimate)postMessage({id,estimate:predict(model,p)});
  else {if(p.cell)postMessage({id,estimate:predict(model,p)});run(model,p,id)}
 }).catch(err=>postMessage({id,error:err.message}))
}
