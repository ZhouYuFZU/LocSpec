const icons={
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',bolt:'M13 2 4 14h7l-1 8 10-13h-8z',down:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 settings:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z',
 reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',layers:'M2 7 12 2l10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 snow:'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11 8 9l-1-4m10 14-1-4 4-2M4 13l4 2-1 4M17 5l-1 4 4 2',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.5',
 box:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10',
 slice:'M3 10 12 5l9 5-9 5zM3 15l9 5 9-5',full:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
 expand:'M3 9 12 4l9 5-9 5zM3 15l9 5 9-5M12 2v6m0 8v6',
 play:'M6 4 20 12 6 20z',pause:'M6 5h4v14H6zM14 5h4v14h-4z',close:'M5 5 19 19M19 5 5 19',
 heat:'M8 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M11 9v9M17 6h4m-4 4h2',
 mean:'M2 12h5l3-8 4 16 3-8h5',diff:'M7 20V4L3 8m4-4 4 4m6-4v16l4-4m-4 4-4-4'
};
function icon(id){return '<svg viewBox="0 0 24 24" fill="'+(['play','pause'].includes(id)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[id]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
const stats=[['hi','最高温度','heat','#f25439'],['lo','最低温度','snow','#2870f6'],['avg','平均温度','mean','#07a587'],['diff','最大温差','diff','#865be7']];
document.querySelector('.stats').innerHTML=stats.map(([k,t,i,c])=>'<div class="card stat" style="--color:'+c+';--bg:'+c+'13"><div class="stathead"><span>'+icon(i)+'</span>'+t+'</div><div class="statnum"><b id="'+k+'">—</b><small>°C</small></div><canvas id="s'+k+'"></canvas></div>').join('');
const keys=[stats[0],stats[2],stats[1]];
$('legend').innerHTML=keys.map(([k,t,i,c])=>'<span><i style="background:'+c+'"></i>'+t+'</span>').join('');
function spark(){
 if(!result)return;
 stats.forEach(([key,title,icon,c])=>{
  let {g,w,h}=context($('s'+key));if(!w)return;
  const r=result.series.map(o=>o[key]),m=Math.min(...r),d=Math.max(...r)-m||1;
  const points=r.map((v,i)=>[result.times[i]*w/result.p.duration,h-4-(h-8)*(v-m)/d]);
  const grad=g.createLinearGradient(0,0,0,h);grad.addColorStop(0,c+'38');grad.addColorStop(1,c+'00');
  line(g,[[0,h],...points,[w,h]],grad,1,true);line(g,points,c,1.65)
 })
}
function chart(){
 if(!result)return;
 const {g,w,h}=context($('trend')),s=result.series;
 const large=w>=600,x0=42,x1=w-22,y1=h-23,y0=14;
 const min=Math.min(...s.map(a=>a.lo)),max=Math.max(...s.map(a=>a.hi));
 let step=[.1,.2,.25,.5,1,2,2.5,3,4,5,6,8,10,15,20,25].find(d=>(Math.ceil(max/d)-Math.floor(min/d))<=(h>165?5:4))||Math.max(25,Math.ceil((max-min)/5));
 let lo=Math.floor(min/step),hi=Math.ceil(max/step);if(lo===hi){hi++;lo--}
 const X=f=>x0+(x1-x0)*result.times[f]/result.p.duration,Y=v=>y1-(y1-y0)*(v/step-lo)/(hi-lo);
 for(let j=lo;j<=hi;j++){
  const y=Y(j*step);line(g,[[x0,y],[x1,y]],'#e4eaf4');
  text(g,+(j*step).toFixed(2)+'°',x0-8,y,'#657895','12px Segoe UI','right')
 }
 const marks=Math.min(result.p.duration,large?8:4);
 for(let j=0;j<=marks;j++)text(g,Math.round(j*result.p.duration/marks)+(j===marks?' s':''),x0+(x1-x0)*j/marks,h-8,'#697c98','12px Segoe UI','center');
 keys.forEach(([k,t,i,c])=>line(g,s.map((o,f)=>[X(f),Y(o[k])]),c,2));
 g.setLineDash([4,3]);line(g,[[X(frame),y0-4],[X(frame),y1]],'#6c80a1',1.1);g.setLineDash([]);
 keys.forEach(([k,t,i,c])=>{g.beginPath();g.arc(X(frame),Y(s[frame][k]),3.9,0,2*Math.PI);g.fillStyle=c;g.fill();g.strokeStyle='white';g.lineWidth=1.4;g.stroke()})
}
function fill(el){el.style.setProperty('--fill',((el.value-el.min)/(el.max-el.min)*100)+'%')}
function show(f=frame){
 frame=Math.max(0,Math.min(+$("time").max,Math.round(f)));$('time').value=frame;fill($('time'));
 $('clock').innerHTML=(result?.times[frame]??0)+' <span>/ '+(result?.p.duration??600)+' s</span>';
 if(!result)return;
 stats.forEach(([k])=>$(k).textContent=result.series[frame][k].toFixed(2));draw();chart();etSummary()
}
let playing=false,raf;
function stop(){playing=false;cancelAnimationFrame(raf);$('play').innerHTML=icon('play');$('play').setAttribute('aria-label','播放动画')}
$('play').onclick=()=>{
 if(playing)return stop();
 if(!result)return;
 if(frame>=result.times.length-1)show(0);
 playing=true;$('play').innerHTML=icon('pause');$('play').setAttribute('aria-label','暂停');
 let last=performance.now(),t=frame;
 function tick(now){
  t+=(now-last)/100*parseInt($('speed').value);last=now;
  if(Math.floor(t)!==frame)show(Math.floor(t));if(frame===result.times.length-1)return stop();raf=requestAnimationFrame(tick)
 }
 raf=requestAnimationFrame(tick)
};
$('time').oninput=()=>{stop();show(+$('time').value)};
const plot=$('plot'),tip=$('tip');
plot.onpointermove=e=>{
 if(!result)return;
 const {left,width}=plot.getBoundingClientRect(),x=e.clientX-left;
 let f=Math.max(0,Math.min(result.times.length-1,Math.round((result.times.length-1)*(x-42)/(width-64))));
 if(e.buttons){stop();show(f)}
 tip.innerHTML='<b>'+result.times[f]+' s</b>'+keys.map(([k,t])=>'<br>'+t+'　'+result.series[f][k].toFixed(2)+' °C').join('');
 tip.style.left=Math.max(0,Math.min(width-155,x+12))+'px';tip.style.top='1px';tip.hidden=false
};
plot.onpointerdown=e=>{plot.setPointerCapture(e.pointerId);plot.onpointermove(e)};plot.onpointerleave=()=>tip.hidden=true;
$('views').children[0].onclick=()=>switchView(false);$('views').children[1].onclick=()=>switchView(true);
$('explode').onclick=()=>{separate=!separate;$('explode').classList.toggle('on',separate);draw()};
$('selected').onchange=()=>{draw();selectET(+$('selected').value)};$('plane').onchange=resetView;
$('thickness').onclick=()=>{enhanced=!enhanced;$('thickness').textContent='厚度 '+(enhanced?'3':'1')+'×';$('thickness').setAttribute('aria-pressed',enhanced);draw()};
$('home').onclick=resetView;
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('view').requestFullscreen();
$('help').onclick=()=>$('about').showModal();$('close').onclick=()=>$('about').close();
let load=1,faces={},current=null,nameCSV='',draft,scope=0;
const labels=['X−  窄侧','X+  窄侧','Y−  底面','Y+  极耳侧','Z−  大面','Z+  大面'];
const defaults=()=>[14.00636465,18.42607871,5.521682405,1.649662155,1,1].map(h=>({h,temp:+$('t0').value}));
function parseRows(text,cols){
 const rows=[];let width,first=true;
 for(const line of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
  if(!line.trim())continue;
  const parts=line.trim().replace(/"/g,'').split(/[,;，\t]/.test(line)?/[,;，\t]/:/\s+/).map(v=>v.trim());
  if(first&&parts.every(v=>v&&/[a-zA-Z\u4e00-\u9fff]/.test(v)&&!Number.isFinite(+v))&&!parts.some(v=>/^(NaN|Infinity)$/i.test(v))){first=false;continue}
  first=false;
  if(!width)width=parts.length;
  if(!cols.includes(parts.length)||width!==parts.length||parts.some(v=>v===''||!Number.isFinite(+v)))throw Error('第 '+(rows.length+1)+' 行格式错误，需要 '+cols.join(' 或 ')+' 列数字');
  const nums=parts.map(Number);if(width===1)nums.unshift(rows.length);
  if(!rows.length?nums[0]!==0:nums[0]<=rows.at(-1)[0])throw Error('时间须从 0 秒开始并严格递增');
  if(nums[0]>1e8)throw Error('时间值过大，请检查秒数');
  if(nums.length===3&&(!(nums[1]>=0&&nums[1]<=5000)||nums[2]<-100||nums[2]>200))throw Error('h 限 0–5000，温度限 −100 至 200 °C');
  if(nums.length===2&&Math.abs(nums[1])>1000)throw Error('电流超出 ±1000 A，请检查单位');
  rows.push(nums)
 }
 if(rows.length<2)throw Error('至少需要两行数据');
 return rows
}
function curveInfo(){
 if(!current)return;
 const end=current.at(-1)[0],dur=+$('duration').value;
 let lo=Infinity,hi=-Infinity;
 for(const [,i] of current){lo=Math.min(lo,i);hi=Math.max(hi,i)}
 $('fileInfo').textContent=nameCSV+' · '+end+' s · '+lo.toFixed(1)+' ~ '+hi.toFixed(1)+' A'+(dur>end?' · 末尾补零':dur<end?' · 截取前 '+dur+' s':'');
 $('currentChart').hidden=false;
 const {w,h,g}=context($('currentChart')),d=hi-lo||1;
 const pts=[];let prev;
 for(let index=0;index<current.length;index+=Math.max(1,Math.floor(current.length/5000))){
  const [t,i]=current[index],x=w*t/end,y=h-4-(h-8)*(i-lo)/d;
  if($('sampling').value==='hold'&&prev!==undefined)pts.push([x,prev]);pts.push([x,y]);prev=y
 }
 line(g,pts,'#2966ed',1.4)
}
$('template').onclick=()=>download(['time_s,current_A','0,0','30,80','180,80','210,0','300,-20','480,40','600,0'],'LocSpec-current');
$('browse').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  if(file.size>8*1024*1024)throw Error('请选择 8 MB 以内的电流文件');
  current=parseRows(await file.text(),[1,2]);nameCSV=file.name;
  $('duration').value=Math.min(86400,Math.ceil(current.at(-1)[0]))
 }catch(err){current=null;$('currentChart').hidden=true;$('fileInfo').textContent=err.message}
 e.target.value='';refresh()
};
function drawFaces(rows){
 $('inherit').textContent=scope?'跟随全局':'恢复默认';
 $('faceForm').innerHTML='<div class="fc fhead"><span>电芯表面</span><span>h · W/(m²·K)</span><span>T∞ · °C</span><span>变化方式</span></div>'+rows.map(({h,temp,rows:r,hold},k)=>
 '<div class="fc"><b>'+labels[k]+'</b><input aria-label="'+labels[k]+' h" type="number" min="0" max="5000" step="any" value="'+h+'"><input aria-label="'+labels[k]+' 介质温度" type="number" min="-100" max="200" step="any" value="'+temp+'"><select aria-label="'+labels[k]+' 变化方式"><option>恒定</option><option>线性时变</option><option>阶梯时变</option></select><div class="knots" hidden><textarea spellcheck="false" aria-label="'+labels[k]+' 时间表"></textarea><div>每行按 <b>秒, h, 温度</b> 填写，可粘贴三列数据。<br>末点之后保持末值。只改变一项时，另一列取相同值。</div></div></div>').join('');
 [...document.querySelectorAll('.fc:not(.fhead)')].forEach((box,i)=>{
  const sel=box.querySelector('select'),knots=box.querySelector('.knots'),area=box.querySelector('textarea'),[a,b]=box.querySelectorAll('input');
  const r=rows[i];sel.selectedIndex=r.rows?(r.hold?2:1):0;
  if(r.rows)area.value=r.rows.map(row=>row.join(', ')).join('\n');
  function sync(){
   const mode=sel.selectedIndex;
   knots.hidden=!mode;a.disabled=b.disabled=!!mode;
   if(mode&&!area.value)area.value='0, '+a.value+', '+b.value+'\n'+Math.max(1,+$('duration').value)+', '+a.value+', '+b.value;
   if(mode){try{const data=parseRows(area.value,[3]);a.value=data[0][1];b.value=data[0][2]}catch{}}
  }
  sel.onchange=area.oninput=sync;sync()
 })
 $('faceHint').textContent=scope?'此芯可单独设置六个面。':'应用于所有未单独设置的电芯。'
}
function readFaces(){
 try{
  const config=[...document.querySelectorAll('.fc:not(.fhead)')].map((box,k)=>{
   const [a,b]=box.querySelectorAll('input'),mode=box.querySelector('select').selectedIndex;
   if(mode){
    let rows;
    try{rows=parseRows(box.querySelector('textarea').value,[3])}catch(e){throw Error(labels[k]+' · '+e.message)}
    return {h:rows[0][1],temp:rows[0][2],rows,hold:mode===2}
   }
   if(!a.value||!b.value||!a.validity.valid||!b.validity.valid)throw Error(labels[k]+' · h 限 0–5000，温度限 −100 至 200 °C');
   return {h:+a.value,temp:+b.value}
  });
  if(scope&&JSON.stringify(config)===JSON.stringify(draft[0]))delete draft[scope];else draft[scope]=config;
  return true
 }catch(e){$('faceHint').textContent=e.message;return false}
}
$('faceLink').onclick=()=> $('edit').click();
$('edit').onclick=()=>{
 draft=structuredClone(faces);if(!draft[0])draft[0]=defaults();
 const total=Math.min(20,Math.max(1,+$('n').value));
 $('scope').innerHTML='<option value="0">全部电芯 · 共用设置</option>'+Array.from({length:total},(_,i)=>'<option value="'+(i+1)+'">电芯 '+(i+1)+(draft[i+1]?' · 已单设':'')+'</option>').join('');
 scope=0;drawFaces(draft[0]);$('editor').showModal()
};
$('scope').onchange=()=>{
 if(!readFaces()){$('scope').value=scope;return}
 if(scope)$('scope').options[scope].textContent='电芯 '+scope+(draft[scope]?' · 已单设':'');
 scope=+$('scope').value;drawFaces(draft[scope]||draft[0])
};
$('inherit').onclick=()=>drawFaces(scope?draft[0]:defaults());
$('discard').onclick=()=>$('editor').close();
$('saveFaces').onclick=()=>{if(!readFaces())return;faces=draft;$('mode').value='4';$('editor').close();refresh()};
function collect(){
 const heat=activeHeat(),p={load:heat.kind==="power"?4:load,cell:cellPayload(),heat};for(const k of ['mode','n','rate','t0','tf','ha','hb','hp','order','duration'])p[k]=+$(k).value;
 if(p.load>=2)p.rate=4;
 if(p.load===3){p.current=current;p.hold=$('sampling').value==='hold'}
 if(p.mode===4)p.faces=faces[0]?faces:{0:defaults()};
 return p
}
let worker,active=false,job=0,timer,token=0,lastKey='',measured='',simKey='',lastPred=0;
const formatTime=ms=>ms>=60000?(ms/60000).toFixed(1)+' min':ms>=1000?(ms/1000).toFixed(2)+' s':Math.max(1,Math.round(ms))+' ms';
function refresh(){
 const single=+$('n').value===1;
 for(let j=0;j<3;j++)$('mode').options[j].disabled=single;
 if(single&&+$('mode').value<3)$('mode').value=3;
 const mode=+$('mode').value;
 $('plate').hidden=$('hp').disabled=mode!==3;
 $('tf').parentElement.parentElement.hidden=$('tf').disabled=mode===4;
 $('advanced').hidden=$('ha').disabled=$('hb').disabled=single||mode===4;
 $('faceLink').hidden=mode!==4;$('edit').classList.toggle('using',mode===4);$('faceSummary').hidden=mode!==4;
 $('faceSummary').textContent='六面独立 · '+Object.keys(faces).filter(k=>+k>0&&+k<=+$('n').value).length+' 芯单独设置';
 $('rateRow').hidden=$('rate').disabled=load>=2;$('udds').hidden=load!==2;$('customLoad').hidden=load!==3;
 $('cells').value=$('n').value;fill($('cells'));
 [...$('loads').children].forEach((b,i)=>b.classList.toggle('active',load===i));
 syncHeat();if(load===3&&heatModel.kind!=="power")curveInfo();
 const p=collect(),key=JSON.stringify(p);refreshCell(p);
 const problem=heatError(p.heat,p.n);$('hint').textContent=problem||(p.load===3&&!current?'请导入电流文件':result&&key!==measured?'参数已更改，运行后更新结果':'');
 const valid=$('params').matches(':valid')&&!problem&&(p.load!==3||!!current);
 $('run').disabled=active||!valid;
 if(active)return;
 if(key===lastKey&&valid)return;lastPred=0;
 clearTimeout(timer);token++;lastKey=valid?key:'';
 $('estimate').textContent=valid?'本机试算…':'—';
 if(valid)timer=setTimeout(()=>worker.postMessage({estimate:true,id:token,p}),360)
}
[...$('loads').children].forEach((b,i)=>b.onclick=()=>{load=i;refresh()});
$('plus').onclick=()=>{$('n').stepUp();refresh()};$('minus').onclick=()=>{$('n').stepDown();refresh()};
$('cells').oninput=()=>$('n').value=$('cells').value;
$('params').oninput=refresh;$('mode').onchange=refresh;
let buildTimer;
function busy(flag){
 if(!flag)clearInterval(buildTimer);
 document.querySelectorAll('#params section').forEach(section=>section.inert=flag);
 active=flag;$('reset').disabled=flag;$('export').disabled=flag||!result;$('cancel').hidden=!flag;$('run').hidden=flag;
}
function solve(){
 if(active||!$('params').reportValidity()||heatError(activeHeat(),+$('n').value)||heatModel.kind!=='power'&&load===3&&!current)return;
 stop();clearTimeout(timer);token++;job=token;busy(true);$('timing').textContent='正在组装模组…';$('hint').textContent='';
 const p=collect();simKey=JSON.stringify(p);if(p.cell)$('basisState').textContent='检查缓存…';
 if(!p.cell&&(!lastPred||lastKey!==simKey))worker.postMessage({id:job,p,estimate:true});
 worker.postMessage({id:job,p})
}
$('params').onsubmit=e=>{e.preventDefault();solve()};
$('params').addEventListener('invalid',e=>{if($('advanced').contains(e.target))$('advanced').open=true},true);
$('reset').onclick=()=>{
 if(enhanced)$('thickness').click();heatModel=initialHeat();powerFile=null;cellState={...original};$('params').reset();document.querySelector('.scrollParams').scrollTop=0;faces={};current=null;nameCSV='';$('fileInfo').textContent='CSV / TXT，时间 (s)、电流 (A) 两列';$('currentChart').hidden=true;
 load=1;refresh();$('advanced').open=false;separate=false;$('explode').classList.remove('on');switchView(false);resetView();show(140);solve()
};
function connect(){
 worker=new Worker(window.workerURL||'worker.js');
 worker.onmessage=({data})=>{
  if(data.estimate){if(data.id===token){lastPred=data.estimate;$('estimate').textContent='约 '+formatTime(data.estimate)}return}
  if(data.id!==job){if(data.error&&data.id===token)$('estimate').textContent='暂不可用';return}
  if(data.building){
   const loading=data.building==='loading';
   $('timing').textContent=loading?'首次加载科学计算库…':'正在生成解析谱基…';
   clearInterval(buildTimer);
   const start=performance.now(),label=loading?'下载中…':'计算中…';
   const elapsed=()=>$('basisState').textContent=label+' '+Math.floor((performance.now()-start)/1000)+' s';
   elapsed();buildTimer=setInterval(elapsed,1000);return
  }
  if(data.metric){clearInterval(buildTimer);markBuilt(data.metric);$('timing').textContent='正在求解温度场…';return}
  if(data.progress){$('timing').textContent='正在计算 · '+Math.floor(100*data.progress)+'%';return}
  busy(false);
  if(data.error){$('timing').textContent=data.error;$('basisState').textContent='未完成';lastKey='';refresh();return}
  const prev=result?.times[frame]??280;
  result=data;initResultET();previewCell=null;measured=simKey;$('export').disabled=false;
  const {p,ms,times}=data;
  $('time').max=times.length-1;
  $('selected').innerHTML=Array.from({length:p.n},(_,i)=>'<option value="'+i+'">电芯 '+(i+1)+'</option>').join('');
  $('count').textContent=p.n+' 芯 · '+p.order*p.n+' 阶';
  $('note').textContent=['恒流 '+p.rate+'C',p.rate+'C 脉冲','UDDS','导入电流','导入功率'][p.load]+(['ohm','et'].includes(p.heat.kind)?' · '+sourceLabel(p.heat):'')+'  /  '+($('mode').options[p.mode].dataset.zh||$('mode').options[p.mode].textContent)+(p.mode===4?'':'  /  '+p.tf+' °C');
  $('timing').textContent='实际耗时 '+formatTime(ms)+' · '+(p.duration*1000/ms).toLocaleString(undefined,{maximumFractionDigits:1})+' × 实时';
  lastKey=simKey;
  refresh();show(Math.round((p.load>=3||p.duration!==600?p.duration:p.load===1?280:Math.min(prev,p.duration))/p.duration*(times.length-1)));spark()
 };
 worker.onerror=()=>{busy(false);$('timing').textContent='模型加载失败，请重新打开网页';$('estimate').textContent='—'}
}
connect();
$('cancel').onclick=()=>{
 worker.terminate();connect();busy(false);lastBasis='';lastKey='';$('timing').textContent='已停止计算';refresh()
};
$('lock').onclick=()=>{fixed=!fixed;$('lock').classList.toggle('on',fixed);$('lock').title=fixed?'恢复逐帧色标':'锁定全时段色标';$('lock').setAttribute('aria-pressed',fixed);draw()};
$('export').onclick=()=>{$('timesExport').textContent='温度统计与工况 · 全部 '+result.times.length+' 帧';$('format').showModal();$('frameExport').textContent='当前帧三维温度场 · '+result.times[frame]+' s';stop()};
$('dismiss').onclick=()=>$('format').close();
function download(rows,name){
 if(document.documentElement.lang==='en')rows=rows.map(translateUI);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);$('format').close()
}
$('frameExport').onclick=()=>{
 const {Y,p}=result,rows=['时间_s,电芯,点号,区域,X_mm,Y_mm,单芯Z_mm,模组Z_mm,温度_C'];
 for(let j=0;j<p.n*623;j++){
  const k=j%623,i=Math.floor(j/623),tab=k>=605;
  const geo=p.cell||referenceCell,[x,y,z]=coords(geo,k);
  rows.push([result.times[frame],i+1,k+1,!tab?'本体':k<614?'负极极耳':'正极极耳',...[x,y,z,z+i*(geo.z+2)].map(v=>+v.toFixed(7)),Y[frame*p.n*623+j]].join(','))
 }
 download(rows,'LocSpec-'+p.n+'cells-'+result.times[frame]+'s')
};
$('timesExport').onclick=()=>{
 if(!result)return;
 const {series,p}=result;
 const rows=['时间_s,最高温度_C,最低温度_C,采样平均温度_C,温差_C,热点电芯,热点点号,电芯数,每芯阶数,负载,倍率_C,模式,初始温度_C,介质温度_C,奇间隙_h,偶间隙_h,冷板_h,发热模式,容量_Ah,内阻_mOhm,内阻含极耳,功率列数,功率含电流'];
 series.forEach(({hi,lo,avg,diff,id},i)=>rows.push([result.times[i],hi,lo,avg,diff,1+Math.floor(id/623),1+id%623,p.n,p.order,['恒流','脉冲','UDDS','导入电流','导入功率'][p.load],p.load>=2?'':p.rate,($('mode').options[p.mode].dataset.zh||$('mode').options[p.mode].textContent),p.t0,...(p.mode===4?['','','']:[p.tf,p.ha,p.hb]),p.mode===3?p.hp:'',p.heat.kind,p.heat.ah??(p.heat.kind==='ref'?20:''),p.heat.mohm??'',p.heat.inclusive??'',p.heat.count??'',p.heat.withI??''].join(',')));
 download(rows,'LocSpec-'+p.n+'cells');
};
new ResizeObserver(()=>{draw();spark();chart()}).observe($('stage'));
const openHeat=initializeHeat();initializeDesign();
function initialHeat(){return new URLSearchParams(location.search).get('demo')==='ref'?{kind:'ref'}:etDemo()}
heatModel=initialHeat();
refresh();show();solve();

