// Tables use SOC rows (%) and temperature columns (°C), values mΩ or mV/K.
const etExample={
 R:'SOC,-10,0,10,25,40,55\n0,8.2,5.6,3.2,2,1.7,1.6\n20,6.1,4.1,2.5,1.5,1.3,1.2\n50,5,3.4,2,1.2,1,0.95\n80,5.3,3.6,2.2,1.3,1.1,1.05\n100,7.2,4.8,2.9,1.8,1.5,1.42',
 E:'SOC,-10,0,10,25,40,55\n0,-0.30,-0.28,-0.27,-0.25,-0.24,-0.23\n20,-0.16,-0.15,-0.14,-0.12,-0.11,-0.1\n50,0.02,0.03,0.04,0.05,0.06,0.07\n80,0.12,0.13,0.14,0.15,0.16,0.17\n100,-0.12,-0.11,-0.10,-0.08,-0.07,-0.06'
};
function etParse(text,name,key){
 const rows=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(r=>r.trim()).map(r=>r.replace(/"/g,'').split(/[,;，\t]/).map(v=>v.trim()));
 if(rows.length<3||rows.length>1001)throw Error('请提供表头和至少两行 SOC，最多 1000 行');
 const header=rows.shift(),x=[],a=[],one=header.length===2&&key==='E';
 if(header[0]!==''&&Number.isFinite(+header[0]))throw Error('首行请填写 SOC 和温度表头');
 if(header.length<(one?2:3)||header.length>501)throw Error('首行从第二列起请填写至少两个温度点');
 const ok=v=>v!==''&&Number.isFinite(+v);
 const y=one?[0]:header.slice(1).map(Number);
 if(!one&&(!header.slice(1).every(ok)||y.some((t,j)=>t< -273.15||t>500||j&&t<=y[j-1])))throw Error('温度列需为递增的摄氏度数值');
 let lo=Infinity,hi=-Infinity;
 for(const row of rows){
  if(row.length!==header.length||!row.every(ok))throw Error('第 '+(x.length+2)+' 行有空值、非数字或列数不符');
  const z=+row[0],v=row.slice(1).map(Number);
  if(z<0||z>100||x.length&&z<=x.at(-1))throw Error('首列 SOC 应在 0–100% 内严格递增');
  x.push(z);a.push(v);lo=Math.min(lo,...v);hi=Math.max(hi,...v)
 }
 if(key!=='E'&&(lo<=0||hi>1000))throw Error('内阻必须大于 0 且不超过 1000 mΩ');
 if(key==='E'&&(lo< -100||hi>100))throw Error('请确认熵热系数单位为 mV/K');
 return {x,y,a,lo,hi,name}
}
function etDemo(){
 return {kind:'et',ah:30,z:80,min:0,max:100,inclusive:true,R:{...etParse(etExample.R,'示例内阻','R'),example:true},E:{...etParse(etExample.E,'示例熵热','E'),example:true},demo:true}
}
function etError(h){
 if(!Number.isFinite(h.ah)||h.ah<.01||h.ah>2000)return '额定容量范围为 0.01–2000 Ah';
 if(!(h.min>=0&&h.max<=100&&h.max>h.min&&h.z>=h.min&&h.z<=h.max))return '请检查初始 SOC 和上下限，范围为 0–100%';
 if(!h.R)return '请导入内阻表，或载入示例数据';
 if(h.inclusive&&Math.min(h.R.lo,h.Rc?.lo??Infinity)*.001<=h.tabR)return '整芯内阻应大于两极耳电阻之和，请核对单位和极耳尺寸';
 return ''
}

function initET(update){
 const ids=['R','Rc','E'],dual=$('etDual'),rev=$('etRev');
 let tab,serial=0,err={},waiting={};
 function open(h){
  serial++;err={};waiting={};
  const et=h.kind==='et';
  tab=et?{R:h.R,Rc:h.Rc,E:h.E}:{};
  for(const [k,v] of Object.entries({Ah:h.ah??'',Z:h.z??80,Min:h.min??0,Max:h.max??100}))$('et'+k).value=v;
  dual.checked=!!h.Rc;rev.checked=et?!!h.E:true;$('etScope').value=h.inclusive===false?'body':'all'
 }
 function fields(){
  return {kind:'et',ah:$('etAh').valueAsNumber,z:$('etZ').valueAsNumber,min:$('etMin').valueAsNumber,max:$('etMax').valueAsNumber,
   inclusive:$('etScope').value==='all',tabR:tabResistance(cellPayload()||referenceCell),R:tab.R,Rc:dual.checked?tab.Rc:null,E:rev.checked?tab.E:null,
   demo:ids.some(k=>tab[k]?.example&&(k==='R'||k==='E'&&rev.checked||k==='Rc'&&dual.checked))}
 }
 function paint(){
  $('titleR').textContent=(dual.checked?'放电内阻':'等效内阻')+' · mΩ';
  $('tableRc').hidden=!dual.checked;$('tableE').hidden=!rev.checked;
  $('etDemoNotice').hidden=!fields().demo;
  let problem='';
  for(const k of ids){
   if($('table'+k).hidden)continue;
   const f=tab[k],cv=$('fig'+k),el=$('info'+k);
   problem ||=waiting[k]?'读取中…':err[k]||(!f?'请导入'+(k==='E'?'熵热系数':k==='R'?(dual.checked?'放电内阻':'等效内阻'):'充电内阻')+'表，或载入示例':'');
   cv.hidden=!f;
   el.textContent=f?f.name+' · '+f.x.length+' 个 SOC 点'+(f.y.length>1?' × '+f.y.length+' 个温度点':''):'选择 CSV / TSV 文件';
   if(f)drawETMap(cv,f,k)
  }
  return problem
 }
 for(const k of ids){
  $('tmpl'+k).onclick=()=>download(etExample[k==='E'?'E':'R'].split('\n'),k==='E'?'entropy_mV_K':'resistance_mOhm');
  $('pick'+k).onclick=()=>$('file'+k).click();
  $('file'+k).onchange=async e=>{
   const f=e.target.files[0];if(!f)return;e.target.value='';
   const seq=serial,ticket={};waiting[k]=ticket;delete tab[k];delete err[k];update();
   try{
    if(f.size>4*1024*1024)throw Error('单张表请控制在 4 MB 内');
    const raw=await f.text();if(seq===serial&&waiting[k]===ticket)tab[k]=etParse(raw,f.name,k)
   }catch(e){if(seq===serial&&waiting[k]===ticket)err[k]=e.message}
   finally{if(seq===serial&&waiting[k]===ticket){delete waiting[k];update()}}
  }
 }
 $('etSample').onclick=()=>{open(etDemo());update()};
 $('panel_et').oninput=update;
 new ResizeObserver(()=>{if($('heating').open&&heatMode==='et')paint()}).observe($('panel_et'));
 return {open,paint,fields}
}
function drawETMap(cv,t,k){
 const {g,w,h}=context(cv);if(!w)return;
 const {x,y,a,lo,hi}=t,span=hi-lo||1,one=y.length===1;
 const X=i=>(x[i]-x[0])/(x.at(-1)-x[0]),Y=j=>one?0:(y[j]-y[0])/(y.at(-1)-y[0]);
 const plot=(i,j)=>[12+(w-(one?24:62))*X(i)+Y(j)*38,h-30-(h-77)*(a[i][j]-lo)/span-Y(j)*23];
 const ix=Array.from({length:Math.min(x.length,52)},(_,i)=>Math.round((x.length-1)*i/(Math.min(x.length,52)-1)));
 const iy=one?[0]:Array.from({length:Math.min(y.length,28)},(_,i)=>Math.round((y.length-1)*i/(Math.min(y.length,28)-1)));
 const shade=v=>'hsl('+(k==='E'?174-150*v:218-48*v)+' 73% '+(67-22*v)+'%)';
 for(let j=iy.length-1;j>0;j--)for(let i=1;i<ix.length;i++){
  const u=ix[i-1],v=ix[i],l=iy[j-1],r=iy[j],pts=[plot(u,l),plot(u,r),plot(v,r),plot(v,l)];
  line(g,pts,shade(((a[u][l]+a[v][r])/2-lo)/span),1,true);
  line(g,[...pts,pts[0]],'#ffffffb0',.8)
 }
 line(g,ix.map(i=>plot(i,0)),k==='E'?'#0d827c':'#2159cf',2);
 const label=(s,x,y,d)=>text(g,s,x,y,'#354f71','11px Segoe UI',d);
 label(+lo.toFixed(4)+' — '+ +hi.toFixed(4),9,10,'left');
 if(!one)label(y[0]+'…'+y.at(-1)+' °C',w-8,10,'right');
 label(x[0]+'%',10,h-10,'left');label('SOC',w/2,h-10,'center');label(x.at(-1)+'%',w-9,h-10,'right')
}
const etKeys=['SOC','体均温','内阻','电流','本体不可逆热','可逆热','极耳热','总热功率'],etUnits=['%','°C','mΩ','A','W','W','W','W'];
let etCell=0;
function selectET(i){etCell=i;$('etWhich').value=i;etSummary()}
function initResultET(){
 etCell=0;$('etDetail').hidden=$('etCaption').hidden=!result.electro;
 if(!result.electro)return;
 $('etWhich').innerHTML=Array.from({length:result.p.n},(_,i)=>'<option value="'+i+'">电芯 '+(i+1)+'</option>').join('');
 $('etSlider').max=result.times.length-1
}
function etSummary(){
 if(!result?.electro)return;
 const {electro:a,p,status:s}=result,i=(frame*p.n+etCell)*8;
 $('etCaption').textContent='电芯 '+(etCell+1)+'　SOC '+a[i].toFixed(1)+'%　'+a[i+2].toFixed(3)+' mΩ　'+a[i+7].toFixed(2)+' W'+(s.cut!==null?'　'+ +s.cut.toFixed(2)+' s 触限停流':'')+(s.clamp?'　超表范围已取端点':'');
 if($('etReport').open)renderET()
}
function renderET(){
 const {p,electro:a,times}=result;
 const read=(j,k)=>a[(j*p.n+etCell)*8+k];
 $('etValues').innerHTML=etKeys.map((key,k)=>'<div>'+key+'<b>'+read(frame,k).toFixed(k===2?3:2)+' '+etUnits[k]+'</b></div>').join('');
 $('etTime').textContent=times[frame]+' s';$('etSlider').value=frame;fill($('etSlider'));
 const entries=[[0],[1],[2],[7,4,5,6]],colors=['#255ff4','#0c9a85','#da5629','#8350cf'];
 entries.forEach((keys,j)=>{
  const {g,w,h}=context($('curve'+j)),all=keys.flatMap(k=>times.map((_,i)=>read(i,k)));
  let l=Math.min(...all),u=Math.max(...all);
  if(u===l){u+=.1;l-=.1}
  const X=i=>52+(w-66)*times[i]/p.duration,Y=v=>h-22-(h-43)*(v-l)/(u-l);
  for(const v of [l,(l+u)/2,u]){
   line(g,[[52,Y(v)],[w-14,Y(v)]],'#e0e8f4');text(g,+v.toFixed(3),46,Y(v),'#415575','11px Segoe UI','right')
  }
  text(g,'0 s',52,h-8);text(g,p.duration+' s',w-14,h-8,'#415575','11px Segoe UI','right');
  keys.forEach((k,r)=>{
   const c=colors[keys.length===1?j:r];
   text(g,(keys.length===1?etKeys[k]+' ('+etUnits[k]+')':['总热 W','本体不可逆','可逆','极耳'][r]),10+r*(w-12)/4,9,c,'bold 12px Microsoft YaHei');
   line(g,times.map((_,i)=>[X(i),Y(read(i,k))]),c,r?1.4:2)
  });
  line(g,[[X(frame),20],[X(frame),h-20]],'#435779',1)
 })
}
$('etCurves').innerHTML=[0,1,2,3].map(j=>'<canvas id="curve'+j+'"></canvas>').join('');
$('etWhich').onchange=()=>selectET(+$('etWhich').value);
$('etDetail').onclick=()=>{stop();$('etReport').showModal();renderET()};
$('etCaption').onclick=()=>$('etDetail').click();
$('etSlider').oninput=()=>show(+$('etSlider').value);
$('etClose').onclick=()=>$('etReport').close();
$('etCsv').onclick=()=>{
 const rows=['time_s,cell,SOC_pct,Tbody_C,R_mOhm,I_A,Pbody_irr_W,Prev_W,Ptabs_W,Pnet_W'];
 result.times.forEach((t,f)=>{for(let j=0;j<result.p.n;j++){
  const i=8*(f*result.p.n+j);rows.push([t,j+1,...result.electro.slice(i,i+8)].join(','))
 }});
 download(rows,'LocSpec-electrothermal')
};
new ResizeObserver(()=>{if($('etReport').open)renderET()}).observe($('etReport'));



