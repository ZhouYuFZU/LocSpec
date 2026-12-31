// Electrical inputs are independent of the cached thermal operators.
let heatModel={kind:'ref'},powerFile=null,heatMode='ref',runAfterHeat=false,readingPower=false;
function tabResistance(geo){
 return ['cu','al'].reduce((r,j)=>r+geo[j+'E']*1e-5*geo[j+'L']/(geo[j+'W']*geo[j+'D']),0)
}
function activeHeat(){
 const h={...heatModel};
 if(h.kind!=='ref')h.tabR=tabResistance(cellPayload()||referenceCell);
 return h
}
function sourceLabel(h){
 if(h.kind==='et')return (h.demo?'示例':'耦合')+' · '+h.ah+' Ah';
 if(h.kind==='ref')return '参考电芯 · 20 Ah';
 if(h.kind==='power')return h.count===1?'功率导入 · 每芯共用':'功率导入 · '+h.count+' 芯';
 if(!h.ah||!h.mohm)return '请设置容量和内阻';
 return h.ah+' Ah · '+h.mohm+' mΩ'
}
function powerError(h,n){
 if(!h.rows)return '请先导入发热功率文件';
 if(h.count!==1&&h.count!==n)return '功率文件含 '+h.count+' 芯数据，当前为 '+n+' 芯，请重新导入';
 if(h.withI&&h.lowestR+1e-14<h.tabR)return '总功率小于极耳焦耳热，请检查电流、功率和极耳参数';
 return ''
}
function heatError(h,n){
 if(h.kind==="et")return etError(h);
 if(h.kind==='ref')return cellPayload()?'新电芯请先设置发热模型':'';
 if(h.kind==='power')return powerError(h,n);
 if(!h.ah||!h.mohm)return '请先设置发热模型';
 return h.inclusive&&h.mohm/1000<=h.tabR?'整芯内阻须大于两极耳电阻之和':''
}
function parsePower(text,name,withI){
 const rows=[];let width=0,first=true,lo=Infinity,hi=-Infinity,lowestR=Infinity;
 const start=withI?2:1;
 for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
  if(!raw.trim())continue;
  const line=raw.trim().replace(/"/g,''),v=line.split(/[,;，\t]/.test(line)?/[,;，\t]/:/\s+/).map(x=>x.trim());
  if(first&&v.every(x=>x&&!Number.isFinite(+x))&&/^(time|t\b|时间|秒)/i.test(v[0])){
   if(/^(current|电流|i(_a|\b))/i.test(v[1])!==withI)throw Error('第二列与所选文件格式不符，请检查是否包含电流列');
   first=false;continue
  }
  first=false;
  if(!width)width=v.length;
  if(v.length!==width||width<=start||width>start+20||v.some(x=>!x||!Number.isFinite(+x)))throw Error('数据第 '+(rows.length+1)+' 行格式不符，请按模板排列时间和功率列');
  const a=v.map(Number);
  if((rows.length?a[0]<=rows.at(-1)[0]:a[0]!==0)||a[0]>1e8)throw Error('时间需从 0 秒开始并严格递增');
  if(withI&&Math.abs(a[1])>1000)throw Error('电流范围为 ±1000 A');
  for(let j=start;j<width;j++){
   if(a[j]<0||a[j]>1e6)throw Error('请检查第 '+(rows.length+1)+' 行，发热功率需在 0–1000000 W 之间');
   lo=Math.min(lo,a[j]);hi=Math.max(hi,a[j]);
   if(withI&&a[1])lowestR=Math.min(lowestR,a[j]/(a[1]*a[1]))
  }
  rows.push(a)
 }
 if(rows.length<2)throw Error('请至少提供两个时间点');
 return {rows,withI,name,count:width-start,lo,hi,lowestR}
}
function heatPlot(h){
 const el=$('powerPlot');el.hidden=!h;
 if(!h)return;
 const {rows,withI,count,hi}=h,{g,w,h:H}=context(el),end=rows.at(-1)[0];
 const hold=$('powerInterp').value==='hold';
 for(let k=0;k<count;k++){
  const pts=[];let prev;
  for(let i=0;i<rows.length;i+=Math.max(1,Math.floor(rows.length/1800))){
   const x=rows[i][0]/end*(w-6)+3,y=H-6-(H-14)*rows[i][k+(withI?2:1)]/(hi||1);
   if(hold&&prev!==undefined)pts.push([x,prev]);pts.push([x,y]);prev=y
  }
  line(g,pts,['#255ff4','#00a083','#d56820','#7552c1'][k%4],1.6)
 }
}
function initializeHeat(){
 const tabs=[...$('heatTabs').children];
 let draft=null,fileError='',generation=0;
 const et=initET(update);
 function fields(){
  if(heatMode==="et")return et.fields();
  if(heatMode==='power')return {...draft,kind:'power',hold:$('powerInterp').value==='hold',tabR:tabResistance(cellPayload()||referenceCell)};
  if(heatMode==='ref')return {kind:'ref'};
  return {kind:'ohm',ah:$('capacity').valueAsNumber,mohm:$('resistance').valueAsNumber,inclusive:$('rScope').value==='all',tabR:tabResistance(cellPayload()||referenceCell)}
 }
 function update(){
  const h=fields(),n=+$('n').value;
  let error=heatError(h,n);
  if(heatMode==="et")error=et.paint()||error;
  if(heatMode==='ohm'){
   const r=h.tabR*1000,amps=+$('rate').value*h.ah;
   if(!$('capacity').validity.valid||!$('resistance').validity.valid)error='请输入额定容量（0.01–2000 Ah）及内阻（0.001–1000 mΩ）';
   $('tabValue').textContent=r.toFixed(4)+' mΩ';
   $('wattsNow').textContent=error?'—':load<2?+amps.toFixed(3)+' A · '+(amps**2*(h.mohm+(h.inclusive?0:r))/1000).toFixed(3)+' W / 芯':load===2?'按 UDDS 原始电流计算':'按导入电流计算';
   $('ohmInfo').textContent=h.inclusive?'整芯内阻包含两极耳。先扣除极耳电阻，再分别计算本体和两极耳的焦耳热。':'本体内阻不含外露极耳。两极耳焦耳热按各自尺寸和电阻率另计。'
  }
  if(heatMode==='power'){
   if(fileError||readingPower)error=fileError||'正在读取数据…';
   $('powerInfo').textContent=draft?draft.name+' · '+(draft.count===1?'各芯共用':draft.count+' 芯')+' · '+draft.rows.at(-1)[0]+' s · '+draft.lo+'–'+draft.hi+' W':'支持 CSV 或 TXT，最多 8 MB';
   $('powerGuide').textContent=$('powerKind').value==='i'?'依次填写时间 (s)、电流 (A)、整芯总发热功率 (W)。按电流分出极耳热并保留集流体汇聚分布。':'依次填写时间 (s)、整芯总发热功率 (W)。无电流时，全部功率均匀施加到本体，极耳仅通过导热升温。';
   heatPlot(draft)
  }
  $('heatError').textContent=error;
  $('saveHeat').disabled=!!error;
  return !error
 }
 function choose(k){
  heatMode=k;
  $('heating').classList.toggle('coupled',k==='et');
  for(const b of tabs){const selected=b.dataset.kind===k;b.classList.toggle('active',selected);$('panel_'+b.dataset.kind).hidden=!selected}
  update()
 }
 tabs.forEach(b=>b.onclick=()=>choose(b.dataset.kind));
 for(const id of ['capacity','resistance','rScope','powerInterp'])$(id).oninput=update;
 $('powerKind').onchange=()=>{draft=null;fileError='';generation++;readingPower=false;update()};
 $('powerPick').onclick=()=>$('powerFile').click();
 $('powerFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value='';
  const seq=++generation;
  readingPower=true;draft=null;fileError='';update();
  try{
   if(file.size>8*1024*1024)throw Error('请选择 8 MB 以内的文件');
   const txt=await file.text();if(seq!==generation)return;
   draft=parsePower(txt,file.name,$('powerKind').value==='i')
  }catch(err){fileError=err.message}finally{if(seq===generation){readingPower=false;update()}}
 };
 $('powerTemplate').onclick=()=>{
  const count=$('powerColumns').value==='all'?+$('n').value:1,amp=$('powerKind').value==='i';
  const rows=[['time_s',...(amp?['current_A']:[]),...Array.from({length:count},(_,i)=>'P'+(i+1)+'_W')].join(',')];
  for(const [t,a,q] of [[0,0,0],[60,40,4],[180,60,9],[300,40,4],[480,0,0],[600,0,0]]){
   rows.push([t,...(amp?[a]:[]),...Array.from({length:count},(_,i)=>+(q*(1+i*.05)).toFixed(3))].join(','))
  }
  download(rows,'LocSpec-power')
 };
 $('heatClose').onclick=()=>$('heating').close();
 $('saveHeat').onclick=()=>{
  if(!update())return;
  heatModel=fields();
  if(heatModel.kind==='power'){
   powerFile=draft;
   $('duration').value=Math.min(86400,Math.ceil(draft.rows.at(-1)[0]))
  }
  $('heating').close();refresh();if(runAfterHeat)solve()
 };
 $('heatEdit').onclick=()=>openHeat(false);
 $('sourceLink').onclick=()=>openHeat(false);
 function openHeat(run){
  runAfterHeat=run;stop();generation++;readingPower=false;
  const custom=!!cellPayload(),h=heatModel;
  tabs.find(b=>b.dataset.kind==='ref').disabled=custom;
  $('capacity').value=h.ah||'';$('resistance').value=h.mohm||'';
  $('rScope').value=h.inclusive===false?'body':'all';
  et.open(h);draft=powerFile;fileError='';
  $('powerKind').value=draft?.withI?'i':'p';$('powerInterp').value=h.hold?'hold':'linear';
  $('saveHeat').textContent=run?'应用并仿真':'应用设置';
  $('heating').showModal();choose(custom&&h.kind==='ref'?'et':h.kind)
 }
 return openHeat
}
function syncHeat(){
 const h=activeHeat(),power=h.kind==='power';
 $('loads').hidden=power;
 $('customLoad').hidden=power||load!==3;
 $('rateRow').hidden=$('rate').disabled=power||load>=2;
 $('udds').hidden=power||load!==2;
 $('udds').textContent=h.kind==='ref'?'原始热源长 600 s，超出后循环使用。':'使用原始 UDDS 电流，每 600 s 循环。';
 $('sourceLink').textContent=sourceLabel(h)+'  ›';
 $('sourceLink').title=power?h.name:'编辑发热模型';
 $('powerCaption').hidden=!power;
 if(power)$('powerCaption').textContent=h.name+' · '+h.rows.at(-1)[0]+' s · '+(h.withI?'含电流':'均匀本体')+' · '+(h.hold?'阶梯':'线性');
 if(h.kind==='et'){
  $('jouleInfo').hidden=false;
  $('jouleInfo').textContent='SOC '+h.z+'% · '+(h.E?'含可逆热':'仅不可逆热')+(load<2?' · '+ +(h.ah*+$('rate').value).toFixed(2)+' A':'')+(h.demo?' · 示例表':'');return
 }
 $('jouleInfo').hidden=power||load>=2||h.kind!=='ohm';
 if(!$('jouleInfo').hidden){
  const a=h.ah*+$('rate').value;
  $('jouleInfo').textContent=+a.toFixed(3)+' A · '+(a*a*(h.mohm*.001+(h.inclusive?0:h.tabR))).toFixed(3)+' W / 芯'+(load===1?'（峰值）':'')
 }
}

