const $=id=>document.getElementById(id);
const palette=[[0,25,50,160],[.115,29,111,242],[.21,5,188,251],[.3,21,219,198],[.4,135,228,101],[.48,246,236,68],[.60,255,162,26],[.77,255,83,29],[1,180,12,38]];
$('colors').style.background='linear-gradient(to top,'+palette.map(([t,...c])=>'rgb('+c+') '+(100*t)+'%').join(',')+')';
const lut=Array.from({length:1024},(_,idx)=>{
 let t=idx/1023,i=1;while(palette[i][0]<t)i++;
 const a=palette[i-1],b=palette[i];return a.slice(1).map((v,j)=>Math.round(v+(t-a[0])/(b[0]-a[0])*(b[j+1]-v)))
});
function context(canvas){
 const d=Math.min(2,devicePixelRatio),w=canvas.clientWidth,h=canvas.clientHeight;
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
 const g=canvas.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);return {g,w,h}
}
// Each visible face has a fixed texture until the data, frame or scale changes.
const textures=new Map(),texturePool=[];
let textureResult=null,textureFrame=-1,textureLock=null;
let enhanced=false,result=null,fixed=false,frame=140,separate=false,section=false,hits=[];
const sceneCamera=setCamera({}),sliceCamera=setCamera({});
const model=$('model'),probe=document.querySelector('.probe');
const image=new ImageData(64,64);
function line(g,points,col,width=1,fill=false){
 g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
 if(fill){g.closePath();g.fillStyle=col;g.fill()}else{g.strokeStyle=col;g.lineWidth=width;g.stroke()}
}
function text(g,s,x,y,c='#51647d',font='12px Segoe UI',align='left'){
 g.fillStyle=c;g.textAlign=align;g.font=font;g.textBaseline='middle';g.fillText(typeof translateUI==='function'?translateUI(s):s,x,y)
}
function draw(opt){
 const design=!!opt?.canvas,plain=design||!result;
 if(!design&&!result&&!previewCell)return;
 const p=design?{cell:opt.geo,n:1}:result?.p||previewCell,{n}=p;
 const geo=p.cell||referenceCell,{x:X,y:L,z:D}=geo,full=L+Math.max(geo.cuL,geo.alL);
 const {Y,series}=result||{}, {lo,hi,id}=plain?{lo:0,hi:1,id:0}:series[frame],{g,w,h}=context(design?opt.canvas:model);
 const cam=design?opt.camera:sceneCamera,{right,down,eye}=projection(cam);
 const split=!design&&separate;
 if(!w||!h)return;
 let low=Math.floor((!plain&&fixed?Math.min(...series.map(t=>t.lo)):lo)*10)/10,high=Math.ceil((!plain&&fixed?Math.max(...series.map(t=>t.hi)):hi)*10)/10;if(high-low<.4){const mid=(high+low)/2;low=mid-.2;high=mid+.2}
 if(!plain)$('ticks').innerHTML=Array.from({length:6},(_,i)=>'<span style="top:'+i*20+'%">'+(high-i*(high-low)/5).toFixed(high-low<1?2:1)+'</span>').join('');
 if(!design){
  hits=[];
  if(textureResult!==result||textureFrame!==frame||textureLock!==fixed){
   textures.clear();textureResult=result;textureFrame=frame;textureLock=fixed
  }
 }
 const off=frame*n*623,fromRight=eye[0]>0,fromTop=eye[1]>=0,fromFront=eye[2]<=0;
 const exaggerate=!design&&enhanced?3:1;
 const thick=D*exaggerate,dz=thick+(split?32:2),Z=(n-1)*dz+thick;
 const span=row=>Math.abs(row[0])*X+Math.abs(row[1])*full+Math.abs(row[2])*Z;
 const scale=Math.max(.001,Math.min((w-(design?54:w<550?90:176))/span(right),
    (h-(design?24:w<550?36:20))/span(down)))*cam.zoom;
 cam.originX=w*.5-(design?0:w<550?26:17);cam.originY=h*.5;
 const center=[cam.originX+cam.panX,cam.originY+cam.panY];
 // Keep overlays in the empty margins, including when zoomed or panned.
 function fitLabels(left,rightEdge){
  const room=(el,space)=>{
   const width=Math.floor(space-30);
   el.style.visibility=width<105?'hidden':'';
   el.style.maxWidth=Math.max(105,width)+'px'
  };
  room($('note'),left);room($('viewhint'),w-rightEdge)
 }
 if(!design&&!section)fitLabels(center[0]-span(right)*scale/2,center[0]+span(right)*scale/2);
 function delta(x,y,z){return [right[0]*x+right[1]*y+right[2]*z,down[0]*x+down[1]*y+down[2]*z]}
 function project(x,y,z){let a=delta(x-X/2,y-full/2,z-Z/2);return [center[0]+a[0]*scale,center[1]+a[1]*scale]}
 function surface(i,o,a,b,U,V,read,shade=1,color){
  const ax=a[0]-o[0],ay=a[1]-o[1],bx=b[0]-o[0],by=b[1]-o[1];
  if(Math.abs(ax*by-bx*ay)<.08)return;
  if(plain){
   const grad=g.createLinearGradient(...o,...b);
   const shades=color||['#44679c','#91baf1'];
   grad.addColorStop(0,shades[0]);grad.addColorStop(1,shades[1]);
   const corners=[o,a,[a[0]+bx,a[1]+by],b,o];
   line(g,corners,grad,1,true);line(g,corners,'#243e5f99',.9);return
  }
  const val=(x,y)=>Y[off+i*623+read(x,y)];
  const key=[i,U,V,read(0,0),read(U-1,0),read(0,V-1),shade].join('/');
  let tile=textures.get(key);
  if(!tile){
   const j=textures.size;
   if(!texturePool[j]){
    const el=document.createElement('canvas');el.width=el.height=64;texturePool.push(el)
   }
   tile=texturePool[j];textures.set(key,tile);
  const pix=image.data;
  for(let j=0,ptr=0;j<64;j++){
   let y=j*(V-1)/63,iy=Math.min(V-2,Math.floor(y)),ry=y-iy;
   for(let k=0;k<64;k++){
    let x=k*(U-1)/63,ix=Math.min(U-2,Math.floor(x)),rx=x-ix;
    const v=(1-ry)*((1-rx)*val(ix,iy)+rx*val(ix+1,iy))+ry*((1-rx)*val(ix,iy+1)+rx*val(ix+1,iy+1));
    const c=lut[Math.max(0,Math.min(1023,Math.round(1023*(v-low)/(high-low))))];
    pix[ptr++]=c[0]*shade;pix[ptr++]=c[1]*shade;pix[ptr++]=c[2]*shade;pix[ptr++]=255
   }
  }
  tile.getContext('2d').putImageData(image,0,0)
  }
  g.save();g.transform(ax/64,ay/64,bx/64,by/64,...o);g.drawImage(tile,0,0);g.restore();
  const corner=[a[0]+bx,a[1]+by];
  line(g,[o,a,corner,b,o],'rgba(18,43,78,.62)',.85);
  hits.push({i,o,ax,ay,bx,by,U,V,read,val})
 }
 const body=(x,y,z)=>x*55+y*5+z;
 function axes(){
  let x=45,y=h-47;const labels=[];
  for(let [t,dir,color] of [['X',[1,0,0],'#e24e36'],['Y',[0,1,0],'#0c9b78'],['Z',[0,0,1],'#2b66f5']]){
    let [u,v]=delta(...dir);if(Math.hypot(u,v)<.15)continue;line(g,[[x,y],[x+u*25,y+v*25]],color,2);
    g.beginPath();g.arc(x+u*25,y+v*25,2.6,0,Math.PI*2);g.fillStyle=color;g.fill();
    let tx=x+u*36,ty=y+v*36;
    for(const [a,b] of labels)if(Math.hypot(tx-a,ty-b)<15){
     tx+=v>0?14:-14;ty+=u>0?-6:6
    }
    labels.push([tx,ty]);
    text(g,t,tx,ty,color,'bold 11px Arial','center')
  }
 }
 if(section&&!plain){
   const i=+$('selected').value,k=$('plane').selectedIndex;
   const dims=[[X,L],[X,exaggerate*D],[exaggerate*D,L]][k],unit=Math.min((w-110)/dims[0],(h-94)/dims[1])*sliceCamera.zoom;
   sliceCamera.originX=(w-45)/2;sliceCamera.originY=(h+18)/2;
   const dx=dims[0]*unit,dy=dims[1]*unit,x=sliceCamera.originX+sliceCamera.panX-dx/2,y=sliceCamera.originY+sliceCamera.panY-dy/2;
   fitLabels(x-24,x+dx);
   const fn=[(u,v)=>body(u,10-v,2),(u,v)=>body(u,5,4-v),(u,v)=>body(5,10-v,u)][k];
   surface(i,[x,y],[x+dx,y],[x,y+dy],k===2?5:11,k===1?5:11,fn);
   text(g,(k===2?'Z  ·  '+D:'X  ·  '+X)+' mm',x+dx/2,y+dy+15,'#3d5476','12px Segoe UI','center');
   g.save();g.translate(x-14,y+dy/2);g.rotate(-Math.PI/2);text(g,(k===1?'Z  ·  '+D:'Y  ·  '+L)+' mm',0,0,'#3d5476','12px Segoe UI','center');g.restore();
   return
 }
 if(eye[1]>.035&&cam.name!=="top"){
 g.save();
 const fade=g.createRadialGradient(w/2,h*.62,8,w/2,h*.62,Math.max(w*.5,h*.79));fade.addColorStop(0,'#cbd8eb');fade.addColorStop(.65,'#e2eaf6');fade.addColorStop(1,'#edf2fa00');
 for(let j=-22;j<=22;j++){
   let a=j*38;
   line(g,[project(a,0,-1000),project(a,0,1300)],fade,.7);
   line(g,[project(-1000,0,a),project(1300,0,a)],fade,.7)
 }
 const mist=g.createLinearGradient(0,0,0,h);mist.addColorStop(0,'#ffffff');mist.addColorStop(.25,'#ffffff40');mist.addColorStop(.75,'#ffffff05');mist.addColorStop(1,'#ffffffc0');g.fillStyle=mist;g.fillRect(0,0,w,h);
 g.filter='blur(10px)';line(g,[[0,0,0],[X,0,0],[X,0,Z],[0,0,Z]].map(a=>project(...a)),'#31558544',1,true);g.restore();
 }
 function cell(i){
  const z=i*dz,end=fromTop?L:0,side=fromRight?X:0,front=fromFront?z:z+thick;
  const v=(x,y,t)=>project(x,y,z+t);
  const tabs=()=>{
    const first=(geo.cuPos<geo.alPos)===fromRight?0:1;
    for(const j of [first,1-first]){
     const {x,w:width,l,d}=terminal(geo,j),y=L+l,lo=(thick-d*exaggerate)/2,up=thick-lo,near=fromFront?lo:up,back=fromFront?up:lo;
     const colors=j?['#98adc4','#f5fbff']:['#b4562b','#ffb476'];
     const face=(u,q)=>605+9*j+u*3+q;
     surface(i,v(x,L,near),v(x,y,near),v(x+width,L,near),3,3,face,.99,colors);
     const edge=fromRight?x+width:x;
     surface(i,v(edge,L,near),v(edge,y,near),v(edge,L,back),3,2,u=>face(u,fromRight?2:0),.91,colors);
     if(fromTop)surface(i,v(x,y,near),v(x,y,back),v(x+width,y,near),2,3,(u,q)=>face(2,q),.88,colors);
    }
  };

  if(!fromTop)tabs();
  surface(i,project(0,0,front),project(0,L,front),project(X,0,front),11,11,(u,q)=>body(q,u,fromFront?0:4));
  surface(i,v(0,end,0),v(0,end,thick),v(X,end,0),5,11,(u,q)=>body(q,fromTop?10:0,u),.97,['#345681','#597fae']);
  surface(i,v(side,0,0),v(side,L,0),v(side,0,thick),11,5,(u,q)=>body(fromRight?10:0,u,q),1,['#9fbfe6','#daeafe']);
  if(Math.abs(eye[2])>.05)line(g,[project(0,end,front),project(X,end,front)],'#ffffff88',1.05);
  if(fromTop)tabs()
 }
 for(let j=0;j<n;j++)cell(fromFront?n-1-j:j);
 axes();if(plain)return;
 const k=Math.floor(id/623),pt=id%623,loc=coords(geo,pt);loc[2]*=exaggerate;
 loc[2]+=k*dz;let [x,y]=project(...loc);
 // Do not label a hidden tab through a different cell or through the base.
 const hit=hitAt(x,y);
 if(hit&&hit.i!==k||pt>=605&&(!fromTop&&hit&&hit.k<605||cam.name==='top'&&cam.reverse))return;
 if(Math.abs(eye[2])>.999999&&k!==(fromFront?0:n-1))return;
 if(w>480&&x>10&&x<w-15&&y>5&&y<h-5&&hi-lo>.02){
  const edge=span(right)*scale*.5,room=center[0]+edge+138<w-80;
  const towardRight=room?x>=center[0]:x<w-228;
  const tx=Math.min(w-186,Math.max(8,room?center[0]+(towardRight?edge+22:-edge-131):(towardRight?x+40:x-149)));
  const ty=Math.min(h-66,Math.max(tx<335?42:14,y-56));
  line(g,[[x,y],[x+(towardRight?18:-18),ty+19],[towardRight?tx:tx+109,ty+19]],'#526582',1);
  g.beginPath();g.arc(x,y,5,0,2*Math.PI);g.fillStyle='#fd4937';g.fill();g.strokeStyle='white';g.lineWidth=2;g.stroke();
  g.save();g.shadowColor='#25457438';g.shadowBlur=12;g.shadowOffsetY=3;g.fillStyle='#fff';g.beginPath();g.roundRect(tx,ty,109,38,8);g.fill();g.restore();
  text(g,'#'+(k+1),tx+10,ty+19,'#536887','600 13px Segoe UI');text(g,hi.toFixed(2)+' °C',tx+99,ty+19,'#ea4836','bold 14px Segoe UI','right')
 }
}
function hitAt(x,y){
 for(let m=hits.length-1;m>=0;m--){
  const {i,o,ax,ay,bx,by,U,V,val,read}=hits[m],dx=x-o[0],dy=y-o[1],det=ax*by-ay*bx;
  let u=(by*dx-bx*dy)/det,v=(ax*dy-ay*dx)/det;
  if(u>=0&&v>=0&&u<=1&&v<=1){
   u=Math.round(u*(U-1));v=Math.round(v*(V-1));const k=read(u,v);
   return {i,k,T:val(u,v)}
  }
 }
}
function pick(e){
 const r=model.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
 const match=hitAt(x,y);
 if(match&&result){
   const {i,k,T}=match;
   const xyz=coords(result.p.cell||referenceCell,k);probe.textContent='电芯 '+(i+1)+' · '+(k<605?'本体':k<614?'负极极耳':'正极极耳')+'   '+T.toFixed(2)+' °C';probe.append(document.createElement('br'),'XYZ · '+xyz.map(a=>+a.toFixed(2)).join(' / ')+' mm');
   probe.style.left=Math.max(4,Math.min(r.width-225,x+14))+'px';probe.style.top=Math.max(0,y-66)+'px';probe.hidden=false;return i
 }
 probe.hidden=true;return -1
}
bindCamera(model,$('camBar'),sceneCamera,()=>draw(),{
 blocked:()=>section,target:()=>section?sliceCamera:sceneCamera,hover:pick,leave:()=>probe.hidden=true,
 select:e=>{
  const k=pick(e);
  if(k>=0){$('selected').value=k;switchView(true);if(result?.electro)selectET(k)}
 }
});
function resetView(){setCamera(section?sliceCamera:sceneCamera);probe.hidden=true;draw()}
function switchView(flag){
 section=flag;probe.hidden=true;$('picker').hidden=!flag;$('note').hidden=flag;
 $('viewhint').textContent=flag?'右键平移 · 滚轮缩放 · 悬停测温':'左键旋转 · 右键平移 · 滚轮缩放 · 点击看截面';
 $('camBar').hidden=$('explode').hidden=flag;
 [...$('views').children].forEach((b,i)=>b.classList.toggle('active',i===+flag));draw()
}


