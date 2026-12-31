// Millimetres, W/(m K), kg/m³, J/(kg K), 10^-8 Ω m. Positions are percentages.
const original={x:137,y:295,z:9,kx:26.8911,ky:16.3456,kz:1.2691,rho:2000,cp:1248.184,
 cuPos:75,cuW:38.8507,cuL:30,cuD:.2,cuK:400,cuRho:8960,cuCp:385,cuE:1.72,
 alPos:25,alW:38.8507,alL:30,alD:.2,alK:238,alRho:2700,alCp:900,alE:2.65};
const referenceCell={...original,kx:26.891064194384736,ky:16.34561360019405,kz:1.2691019568619462,cp:2496367.7657034365/2000,cuW:38*137/134,alW:38*137/134};
const sample={...original,x:160,y:245,z:8,cuPos:76,alPos:21,cuW:33,alW:35,cuL:23,alL:35,cuD:.26,alD:.17,kx:32,ky:14,kz:1.05,rho:2150,cp:1200};
let cellState={...original},previewCell=null,editGeo=null,camera=setCamera({single:true}),lastBasis='',basisLabel='';
const cellFields=Object.keys(original),shape=c=>[c.x,c.y,c.z].join(' × ')+' mm';
function precise(c){return Object.fromEntries(cellFields.map(k=>[k,c[k]===original[k]?referenceCell[k]:c[k]]))}
function cellPayload(){return cellFields.every(k=>cellState[k]===original[k])?null:precise(cellState)}
function terminal(c,j){
 const p=j?'al':'cu',width=c[p+'W'];
 return {x:c[p+'Pos']*c.x/100-width/2,w:width,l:c[p+'L'],d:c[p+'D']}
}
function coords(c,k){
 if(k<605)return [c.x*Math.floor(k/55)/10,c.y*Math.floor(k%55/5)/10,c.z*(k%5)/4];
 const t=terminal(c,k>=614);
 return [t.x+1+(k-605)%3*(t.w/2-1),c.y+t.l*Math.floor((k-605)%9/3)/2,c.z/2]
}
function geometryError(c){
 const a=terminal(c,0),b=terminal(c,1);
 for(const [t,k] of [[a,'负'],[b,'正']]){
  if(t.x<=0||t.x+t.w>=c.x)return k+'极耳超出电芯宽度，请调整中心位置或宽度';
  if(t.d>=c.z)return k+'极耳厚度须小于本体厚度'
 }
 if(Math.max(a.x,b.x)<=Math.min(a.x+a.w,b.x+b.w))return '正、负极耳不能接触或重叠，请调整位置或宽度';
 return ''
}
function markBuilt(t){
 lastBasis=JSON.stringify([+$('order').value,cellPayload()]);
 basisLabel=t.preset?'预置模型':t.memory?'内存复用':t.hit?'缓存 · '+formatTime(t.ms):'已构建 · '+formatTime(t.ms);
 $('basisState').textContent=basisLabel
}
function refreshCell(p){
 $('dims').textContent=shape(cellState)+(p.cell?' · 自定义':'');
 $('basisTime').hidden=!p.cell;
 if(!active)$('basisState').textContent=lastBasis===JSON.stringify([p.order,p.cell])?basisLabel:cellFields.every(k=>cellState[k]===sample[k])?'预置模型':'浏览器构基';
 const changed=result&&(JSON.stringify(result.p.cell)!==JSON.stringify(p.cell)||result.p.n!==p.n||JSON.stringify(result.p.heat)!==JSON.stringify(p.heat));
 if(changed){
  stop();result=null;$('etDetail').hidden=$('etCaption').hidden=true;probe.hidden=true;$('tip').hidden=true;switchView(false);
  stats.forEach(([k])=>{$(k).textContent='—';context($('s'+k))});context($('trend'));
  $('clock').textContent='待仿真';$('time').value=0;fill($('time'));$('export').disabled=true;
  $('timing').textContent='请运行仿真以更新温度场'
 }
 previewCell=!result&&Number.isInteger(p.n)&&p.n>0&&p.n<=20?p:null;
 $('viewTitle').textContent=result?'三维温度场':'几何预览';
 document.querySelector('.scale').hidden=!result;
 for(const id of ['lock','play','speed','time'])$(id).disabled=!result;
 $('views').children[1].disabled=!result;
 if(previewCell){
  $('note').textContent=shape(cellState)+' · 运行后显示温度';
  $('count').textContent=p.n+' 芯 · '+p.order*p.n+' 阶';
  $('viewhint').textContent='左键旋转 · 右键平移 · 滚轮缩放';draw()
 }else if(result&&!section)$('viewhint').textContent='左键旋转 · 右键平移 · 滚轮缩放 · 点击看截面'
}
function initializeDesign(){
 const field=(key,title,unit,min,max)=>'<label><span>'+title+'</span><div><input aria-label="'+title+'" id="c_'+key+'" required type="number" step="any" min="'+min+'" max="'+max+'"><small>'+unit+'</small></div></label>';
 const panel=(id,head,fields,rows)=>{
  $(id).innerHTML='<h3>'+head+'</h3><div class="phys">'+fields.map(f=>field(...f)).join('')+'</div>'+
   '<div class="metal"><span>极耳参数</span><b>负极 · 铜</b><b>正极 · 铝</b>'+rows.map(([k,t,u,a,b])=>'<span>'+t+'<small>'+u+'</small></span>'+['cu','al'].map((j,i)=>field(j+k,(i?'正':'负')+'极耳'+t,'',a,b)).join('')).join('')+'</div>'
 };
 panel('geometry','电芯本体',[['x','宽度 X','mm',1,1000],['y','高度 Y','mm',1,1000],['z','厚度 Z','mm',1,1000]],
 [['Pos','中心位置','% 宽度',0,100],['W','宽度','mm',2.1,500],['L','伸出长度','mm',1,300],['D','厚度','mm',.01,10]]);
 panel('materials','本体导热系数 · W/(m·K)',[['kx','X 方向','',.01,1000],['ky','Y 方向','',.01,1000],['kz','Z 方向','',.01,1000],['rho','密度 · kg/m³','',10,30000],['cp','比热容 · J/(kg·K)','',10,10000]],
 [['K','导热系数','W/(m·K)',.01,1000],['Rho','密度','kg/m³',10,30000],['Cp','比热容','J/(kg·K)',10,10000],['E','电阻率','10⁻⁸ Ω·m',.01,10000]]);
 $('materials').insertAdjacentHTML('beforeend','<small>本体按密度与比热容的乘积计算。默认值为体积热容的等效拆分。电阻率同时用于对应集流体。</small>');
 $('geometry').insertAdjacentHTML('beforeend','<small>自定义电芯需设置容量和内阻，或导入功率。极耳沿厚度居中。</small>');
 function pane(index){$('geometry').hidden=!!index;$('materials').hidden=!index;
  [...$('designTabs').children].forEach((el,k)=>el.classList.toggle('active',k===index));paint()}
 [...$('designTabs').children].forEach((el,k)=>el.onclick=()=>pane(k));
 const paint=()=>{if(editGeo&&$('designer').open)draw({canvas:$('prototype'),geo:editGeo,camera})};
 function validate(){
  let error='',c={};
  for(const k of cellFields){
   const el=$('c_'+k);c[k]=el.valueAsNumber;
   if(!el.validity.valid&&!error)error=(el.dataset.zhLabel||el.getAttribute('aria-label'))+' 请输入 '+el.min+' 至 '+el.max+' 之间的数值'
  }
  if(!error)error=geometryError(precise(c));
  $('problem').textContent=error;
  $('simulateCell').disabled=$('applyCell').disabled=!!error;
  if(error){$('liveDims').textContent='上一次有效尺寸';return}
  editGeo=precise(c);
  $('liveDims').textContent=shape(c);
  const v=c.x*c.y*c.z/1e3;
  $('vol').textContent=+v.toFixed(2)+' cm³';$('heatCap').textContent=+(v*editGeo.rho*editGeo.cp*1e-6).toFixed(2)+' J/K';
  paint();return c
 }
 function fillCell(c){for(const k of cellFields)$('c_'+k).value=c[k];validate()}
 $('design').onclick=()=>{
  stop();setCamera(camera);$('designer').showModal();pane(0);fillCell(cellState)
 };
 $('exitDesign').onclick=()=>$('designer').close();
 $('restoreCell').onclick=()=>fillCell(original);$('sampleCell').onclick=()=>fillCell(sample);
 $('cellInputs').oninput=validate;$('cellInputs').onsubmit=e=>e.preventDefault();
 function apply(run){
  const c=validate();if(!c)return;
  cellState=c;$('designer').close();refresh();
  if(heatError(activeHeat(),+$('n').value)){openHeat(run);return}
  if(run)solve()
 }
 $('applyCell').onclick=()=>apply(false);$('simulateCell').onclick=()=>apply(true);
 const canvas=$('prototype');
 $('resetCamera').onclick=()=>{setCamera(camera);paint()};
 bindCamera(canvas,$('cellBar'),camera,paint);
 new ResizeObserver(paint).observe(canvas)
}

