// Loaded inside the solver worker. Geometry, tables and currents stay on this device.
const runtimeURL='https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let runtime;
const recentBases=new Map();
async function startPython(){
 const read=async name=>{
  const response=await fetch(name);
  if(!response.ok)throw Error(name);
  return response.text()
 };
 importScripts(runtimeURL+'pyodide.js');
 const [py,core,entry]=await Promise.all([loadPyodide({indexURL:runtimeURL}),read('structured.py'),read('build_cell.py')]);
 await py.loadPackage('scipy');
 py.FS.writeFile('structured.py',core);
 py.runPython(entry);
 return py
}
async function buildBasis(order,cell,id){
 const request=JSON.stringify({order,cell});
 if(recentBases.has(request))return {data:recentBases.get(request),metric:{memory:true}};
 if(isExample(cell)){
  const data=await file('sample'+order+'.bin');
  return {data,metric:{preset:true}}
 }
 let py;
 postMessage({id,building:runtime?'prepare':'loading'});
 try{py=await (runtime??=startPython())}
 catch(err){
  runtime=null;console.error(err);
  throw Error('构基组件加载失败，请检查网络后重试。也可选择预设电芯。')
 }
 postMessage({id,building:'running'});
 const start=performance.now();
 let output;
 try{
  py.globals.set('request_json',request);
  output=py.runPython('web_build(request_json)');
  const bytes=output.toJs();
  if(bytes.byteLength!==8*(8*order*order+631*order))throw Error('Unexpected basis size');
  const data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  if(recentBases.size>=4)recentBases.delete(recentBases.keys().next().value);
  recentBases.set(request,data);
  return {data,metric:{ms:performance.now()-start}}
 }catch(err){
  console.error(err);
  throw Error('构基未通过数值检查，请调整参数后重试')
 }finally{
  output?.destroy();py.globals.delete('request_json')
 }
}
