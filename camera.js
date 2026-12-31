// Local frame in the cell coordinates: screen right, screen down and toward the eye.
const vDot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vCross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const vUnit=a=>{const length=Math.hypot(...a);return a.map(x=>x/length)};
const vMix=(a,b,c,s)=>a.map((x,i)=>c*x+s*b[i]);
const standardViews=[
 ['front','正视','XY','背视','从 Z− 侧看向 Z+'],
 ['side','侧视','YZ','左视','从 X+ 侧看向 X−'],
 ['top','俯视','XZ','仰视','从 Y+ 侧看向 Y−'],
 ['cabinet','斜二测','','','正面 XY 保持原形，Z 轴沿右上 45° 缩短为一半']
];
function setCamera(c,name='home',reverse=false){
 const a=c.single?.52:.69,b=c.single?.32:.22;
 let right=[Math.cos(a),0,Math.sin(a)],down=[Math.sin(b)*Math.sin(a),-Math.cos(b),-Math.sin(b)*Math.cos(a)];
 const k=reverse?-1:1;
 if(name==='front'){right=[k,0,0];down=[0,-1,0]}
 if(name==='side'){right=[0,0,k];down=[0,-1,0]}
 if(name==='top'){right=[1,0,0];down=[0,0,-k]}
 if(name==='cabinet'){right=[1,0,Math.SQRT1_2/2];down=[0,-1,-Math.SQRT1_2/2]}
 const eye=vUnit(vCross(right,down)),u=vUnit(right),v=vCross(eye,u);
 // Carry the 2-D shear separately, fading to a pure rotation when leaving cabinet.
 Object.assign(c,{u,v,eye,name,reverse,panX:0,panY:0,zoom:1,skew:name==='cabinet'?1:0,
  sx:Math.hypot(...right),shear:vDot(down,u),sy:vDot(down,v)});
 c.refresh?.();return c
}
function projection(c){
 const k=c.skew;
 return {right:c.u.map(x=>x*(1+k*(c.sx-1))),down:vMix(c.v,c.u,1+k*(c.sy-1),k*c.shear),eye:c.eye}
}
function orbit(c,dx,dy,roll=false){
 if(!dx&&!dy)return;
 // Screen-space trackball. There is no world-up pole or pitch limit.
 const angle=roll?dx:Math.hypot(dx,dy),cos=Math.cos(angle),sin=Math.sin(angle);
 let u=c.u,v=c.v;
 if(roll){
  u=vMix(c.u,c.v,cos,-sin);v=vMix(c.v,c.u,cos,sin)
 }else{
  const h=dx/angle,j=dy/angle,t=vMix(u,v,h,j),d=vMix(t,c.eye,cos-1,sin);
  u=vMix(u,d,1,h);v=vMix(v,d,1,j)
 }
 c.u=vUnit(u);c.eye=vUnit(vCross(c.u,v));c.v=vCross(c.eye,c.u);
 c.skew=Math.max(0,c.skew-Math.abs(angle)*1.6);
 if(c.name!=='free'){c.name='free';c.refresh?.()}
}
function bindCamera(canvas,bar,c,paint,options={}){
 const {select,hover,leave,blocked}=options;
 let pointer=null,raf=0;
 const redraw=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;paint()})};
 const buttons=standardViews.map(([name,title,plane,back,tip])=>{
  const b=document.createElement('button');b.type='button';b.dataset.view=name;
  b.onclick=()=>{leave?.();setCamera(c,name,!!back&&c.name===name&&!c.reverse);paint()};
  bar.append(b);
  return ()=>{
   const selected=c.name===name,other=selected&&c.reverse;
   b.setAttribute('aria-pressed',String(selected));
   const opposite={front:'从 Z+ 侧看向 Z−',side:'从 X− 侧看向 X+',top:'从 Y− 侧看向 Y+'};
   b.title=(other?opposite[name]:tip)+(back?' · 再点切换对面':'');
   b.textContent=other?back:title;
   if(plane){const span=document.createElement('span');span.textContent=plane;b.append(span)}
  }
 });
 c.refresh=()=>buttons.forEach(f=>f());c.refresh();
 const target=()=>options.target?.()||c;
 const release=()=>{pointer=null;canvas.classList.remove('panning')};
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointerdown=e=>{
  const pan=e.button===2;
  if(pointer||(!pan&&(blocked?.()||e.button!==0)))return;
  if(pan){e.preventDefault();canvas.classList.add('panning')}
  canvas.setPointerCapture(e.pointerId);leave?.();
  pointer={pan,cam:target(),id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}
 };
 canvas.onpointermove=e=>{
  if(!pointer){hover?.(e);return}
  if(e.pointerId!==pointer.id)return;
  const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
  if(!pointer.moved&&Math.hypot(dx,dy)<4)return;
  pointer.moved=true;pointer.x=e.clientX;pointer.y=e.clientY;
  if(pointer.pan){pointer.cam.panX+=dx;pointer.cam.panY+=dy;redraw();return}
  const rate=Math.PI/Math.max(160,Math.min(400,canvas.clientWidth*.8,canvas.clientHeight));
  orbit(c,dx*rate,dy*rate,e.shiftKey);redraw()
 };
 canvas.onpointerup=e=>{
  if(e.pointerId!==pointer?.id)return;
  if(!pointer.pan&&!pointer.moved&&Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)<4)select?.(e);
  release()
 };
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(e.pointerId===pointer?.id)release()};
 canvas.onpointerleave=()=>leave?.();
 canvas.onwheel=e=>{
  e.preventDefault();leave?.();
  const cam=target(),rect=canvas.getBoundingClientRect();
  const zoom=Math.max(.45,Math.min(6,cam.zoom*Math.exp(-e.deltaY*.001)));
  // Preserve the projected sample under the cursor.
  const factor=1-zoom/cam.zoom;
  cam.panX+=(e.clientX-rect.left-(cam.originX??rect.width/2)-cam.panX)*factor;
  cam.panY+=(e.clientY-rect.top-(cam.originY??rect.height/2)-cam.panY)*factor;
  cam.zoom=zoom;redraw()
 }
}
