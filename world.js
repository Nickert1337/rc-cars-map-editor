import {viewBatches} from './view-batches.js';
import {peopleView} from './people.js';
import {meshIndex} from './mesh-index.js';
import * as T from './three.module.min.js';
import {fetchSurfaces} from './surfaces.js';
import {createHierarchy} from './hierarchy.js';
import {createHandles} from './handles.js';
import {clearStart} from './spawn.js';
import {examples,archivedProjects,makeCity,exportCity} from './city.js';
import {streetMeshes,objectHeight} from './street-props.js';
import {cityCollision,driver,shoppers,suspension,chaseCar,lapClock} from './city-drive.js';
import {citySurfaces} from './city-art.js';
const $=id=>document.getElementById(id);
const vec=(...a)=>new T.Vector3(...a);
const clamp=T.MathUtils.clamp;
const view=$('viewport'), mini=$('mini'), ctx=mini.getContext('2d');
const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1,.045,1000);
camera.rotation.order='YXZ';
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
const gl=renderer.getContext(),debugGpu=gl.getExtension('WEBGL_debug_renderer_info');
const adapter=debugGpu?gl.getParameter(debugGpu.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
const software=/SwiftShader|Basic Render Driver|WARP|llvmpipe|Software Rasterizer/i.test(adapter);
const gpuName=adapter.match(/(?:RTX|GTX) [A-Za-z0-9 ]+|Radeon[^,(]+|Intel[^,(]+/)?.[0]?.trim();
$('gpu').textContent=software?'Software rendering':gpuName||'Renderer';
$('gpu').classList.toggle('software',software);
$('gpu').title=adapter+' · F3 for frame times';
function toggleMetrics(){
  $('metrics').hidden=!$('metrics').hidden;
  $('gpu').setAttribute('aria-pressed',String(!$('metrics').hidden));
  hot=true;
}
$('gpu').onclick=toggleMetrics;
let frameTimes=[],lastPaint=0,lastStats=0;
function measureFrame(time){
  if($('metrics').hidden){lastPaint=0;return}
  if(lastPaint&&time-lastPaint<500)frameTimes.push(time-lastPaint);
  else frameTimes=[];
  if(!lastPaint||time-lastStats>500){
    const times=frameTimes.sort((a,b)=>a-b);
    const rate=times.length?Math.round(1000*times.length/times.reduce((a,b)=>a+b,0))+' FPS · p95 '+
      times[Math.floor(times.length*.95)].toFixed(1)+' ms':'Move to measure frame times';
    const stats=renderer.info.render;
    $('metrics').textContent=adapter.split(' Direct3D')[0].replace(/^ANGLE\([^,]+, /,'')+'\n'+rate+'\n'+
      canvas.width+' × '+canvas.height+' · '+stats.triangles.toLocaleString('en-US')+' triangles · '+stats.calls+' draws';
    frameTimes=[];lastStats=time;
  }
  lastPaint=time;
}
renderer.outputColorSpace=T.SRGBColorSpace;
const canvas=renderer.domElement;
canvas.tabIndex=0;
view.append(canvas);
let hot=false,hover=false;
function resize(){
  const w=view.clientWidth,h=view.clientHeight;
  if(!w||!h)return;
  const mode=$('quality').value,limit=mode==='fast'?(software?300000:1600000):
    mode==='auto'&&software?600000:Infinity;
  hot=true;camera.aspect=w/h;camera.updateProjectionMatrix();
  renderer.setDrawingBufferSize(w,h,Math.min(1.7,devicePixelRatio,Math.sqrt(limit/(w*h))));
  canvas.style.width=w+'px';canvas.style.height=h+'px';
}
$('quality').onchange=resize;
new ResizeObserver(resize).observe(view);
resize();
scene.background=new T.Color(0xaccfe2);
scene.fog=new T.FogExp2(0xbed9e6,0.004);
const sky=new T.Mesh(new T.SphereGeometry(640,36,24),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,
  vertexShader:'varying float h; void main(){ h=normalize(position).y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  uniforms:{night:{value:false}},
  fragmentShader:'varying float h; uniform bool night; void main(){ float t=smoothstep(-.06,.45,h); gl_FragColor=vec4(night?mix(vec3(.29,.26,.45),vec3(.025,.055,.16),t):mix(vec3(.86,.91,.94),vec3(.31,.63,.87),t),1.); }'
}));
scene.add(sky);
const ambient=new T.HemisphereLight(0xfff9ea,0x8292a5,1.66);
scene.add(ambient);
const sun=new T.DirectionalLight(0xffefcf,2.1);
sun.position.set(-80,145,60);scene.add(sun);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false;
sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-102,right:102,top:102,bottom:-102,near:1,far:370});
sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.06;sun.shadow.bias=-.00055;
scene.add(sun.target);
const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.92,side:T.DoubleSide,flatShading:true});
const wires=new T.MeshBasicMaterial({wireframe:true,color:0x172b33,transparent:true,opacity:.36,depthWrite:false,side:T.DoubleSide});
const shapeMaterial=new T.MeshBasicMaterial({
  color:0x13d5fc,transparent:true,opacity:.2,depthWrite:false,side:T.DoubleSide,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,forceSinglePass:true
});
const shapeWire=new T.MeshBasicMaterial({wireframe:true,color:0x72eeff,transparent:true,opacity:.42,depthWrite:false});
const route=new T.Group();scene.add(route);
const brush=new T.Mesh(new T.SphereGeometry(1,36,22),new T.MeshBasicMaterial({color:0xffbd3d,transparent:true,opacity:.24,depthWrite:false,side:T.DoubleSide}));
const ring=new T.Mesh(new T.RingGeometry(.98,1,80),new T.MeshBasicMaterial({color:0xffdc79,side:T.DoubleSide,depthTest:false,transparent:true,opacity:.95}));
ring.rotation.x=-Math.PI/2; ring.renderOrder=5;
brush.visible=ring.visible=false;scene.add(brush,ring);
const ray=new T.Raycaster(), pointer=new T.Vector2();
let model, display, wire, geometry, original, xyz, partIndex, fullIndices, collisionIndices;
let shapes,shapeLines;
let people,street,surfaces, surfaceLoad, materialNames=[];
let current, project={}, busy=false, tool='fly', drag=null, inside=false, dirty=false, timer;
let history=[],future=[], altered=new Set(), index;
const changed=new Set();
const keys=new Set();
const hierarchy=createHierarchy(scene,focusParts,commitSelection,notice,action=>{
  dirty=true;remember(action);
},()=>hot=true);
const handles=createHandles(camera,canvas,hierarchy);
function notice(text,ms=3200){
  clearTimeout(timer);$('toast').hidden=false;$('toast').textContent=text;
  if(ms)timer=setTimeout(()=>$('toast').hidden=true,ms);
}
function report(err){console.error(err);notice(err.message||String(err),7500)}
async function get(name){
  const res=await fetch(name);
  if(!res.ok)throw Error('Could not load data. Restart the 3D editor.');
  return await res.json();
}
setInterval(()=>fetch('alive').catch(()=>{}),45000);
function tint(label,solid,id){
  const n=label.toLowerCase();
  for(const [re,c] of [
    [/sea|water|stream|river|ocean|lake|more\d/,0x379caa],
    [/grass|tree|flora|leav|bush|plant|kust|trava|palm|green/,0x75914c],
    [/asph|road|street|pavement|shosse/,0x6a737b],
    [/sand_wet|rubbish|coast|sand_half/,0xc8a16b],
    [/sand|beach|pesok/,0xe7c592],
    [/path|tramp|gravel|soil|ground|dirt/,0xc39361],
    [/rock|mont|stone|cliff|gora/,0x9b8b73],
    [/wood|log|rope|board|beam|bark|barrel/,0x935e39],
    [/red|roof|brick|kirp|tile/,0xb4573d],
    [/blue|glass|window|wind|metal/,0x6588a0],
    [/wall|concr|column|cement|floor|cap/,0xbbb19c],
    [/arrow|start|sign|icon|shc/,0xe39147],
    [/sky|cloud/,0xaccfe2],
    [/umbrella|zont|sail|flag|surf|shop|tent/,0xdb7456]
  ])if(re.test(n))return new T.Color(c);
  return new T.Color().setHSL((.055+(id%9)*.01),solid?.17:.22,.32+Math.abs(id%5)*.032);
}
function releaseRoute(){
  for(const m of route.children){m.geometry.dispose();m.material.dispose()}
  route.clear();
}
function point(pos){return vec(pos[0],pos[1],pos[2])}
function marker(n){return project.changes?.[n]||model.markers[n]}
const fields=['posX','posY','posZ','yaw'].map($);
const colors={Start:'#ff8566',Gate:'#ffca4a',Waypoint:'#56e0cb',Object:'#c19bff'};
let selected='Player', state={}, sending=false, poll;
const heading=new T.ArrowHelper(vec(0,0,-1),vec(),1.7,0xffce61,.45,.28);
scene.add(heading);
function showSelection(){
  const values=marker(selected);
  $('selection').value=selected;
  for(const pin of $('pins').children)pin.classList.toggle('selected',pin.dataset.name===selected);
  fields.forEach((field,i)=>{
    field.value=values[i].toFixed(5);
    field.dataset.shown=field.value;
  });
  const angle=T.MathUtils.degToRad(values[3]);
  heading.position.copy(point(values));heading.position.y+=.16;
  heading.setDirection(vec(Math.sin(angle),0,Math.cos(angle)));
  heading.visible=tool==='objects';
  hot=true;
}
function setMarker(name,values){
  if(values.every((v,i)=>v===model.markers[name][i]))delete project.changes[name];
  else project.changes[name]=values;
  if(model.objects?.[name])street.reset();
  if(model.route.includes(name))buildRoute();
  if(name===selected)showSelection();
  dirty=true;updateStatus();
}
function remember(action){
  history.push(action);if(history.length>60)history.shift();future=[];updateStatus();
}
function validMarker(data,name,values){
  return Object.hasOwn(data.markers,name)&&Array.isArray(values)&&values.length===4&&
    values.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<10000&&(i===3||
      (v>=Math.min(data.bounds[0][i],data.markers[name][i])&&v<=Math.max(data.bounds[1][i],data.markers[name][i]))));
}
function editMarker(values){
  if(locked())return;
  if(!validMarker(model,selected,values)){notice('Check the coordinates and scene bounds.');return}
  const before=marker(selected);
  if(before.every((v,i)=>v===values[i]))return;
  setMarker(selected,values);
  remember({name:selected,before,after:values});
}
function dragPosition(e,plane){
  cursor(e);camera.updateMatrixWorld();ray.setFromCamera(pointer,camera);
  return ray.ray.intersectPlane(plane,vec());
}
function makePins(){
  const filter=$('category').value;
  const names=['Player',...model.route,...Object.keys(model.markers).filter(n=>model.types[n]==='Object')]
    .filter(n=>!filter||model.types[n]===filter);
  if(!names.includes(selected))selected=names[0];
  $('selection').replaceChildren();$('pins').replaceChildren();
  for(const name of names){
    const type=model.types[name];
    const label=model.objects?.[name];
    const title=label==='Conus'?'Traffic cone':label==='Ball_CB'?'Ball':label?'Soda can':type==='Gate'?'Checkpoint':type;
    $('selection').add(new Option(title+' · '+name,name));
    const pin=document.createElement('button');
    pin.className='pin';pin.dataset.name=name;pin.setAttribute('aria-label',name);
    pin.style.setProperty('--pin',colors[type]);
    pin.oncontextmenu=e=>e.preventDefault();
    pin.onpointerdown=e=>{
      if(e.button!==0||drag||busy)return;
      selected=name;showSelection();
      if(locked())return;
      const start=marker(name),plane=new T.Plane(vec(0,1,0),-start[1]);
      const anchor=dragPosition(e,plane);
      if(!anchor)return;
      pin.setPointerCapture(e.pointerId);
      drag={name,start,plane,anchor};
    };
    pin.onpointermove=e=>{
      if(drag?.name!==name)return;
      const pos=dragPosition(e,drag.plane);
      if(!pos)return;
      const delta=pos.sub(drag.anchor),[x,y,z,yaw]=drag.start;
      const next=[x+delta.x,y,z+delta.z,yaw];
      if(validMarker(model,name,next))setMarker(name,next);
    };
    pin.onlostpointercapture=pin.onpointerup=()=>{if(drag?.name===name)finish()};
    $('pins').append(pin);
  }
  showSelection();
}
function positionPins(){
  camera.updateMatrixWorld();
  const width=canvas.clientWidth,height=canvas.clientHeight;
  for(const pin of $('pins').children){
    const projected=point(marker(pin.dataset.name)).project(camera);
    pin.hidden=Math.abs(projected.z)>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;
    pin.style.left=(projected.x+1)*width/2+'px';
    pin.style.top=(1-projected.y)*height/2+'px';
  }
}
$('category').onchange=makePins;
$('selection').onchange=()=>{selected=$('selection').value;showSelection()};
$('locate').onclick=()=>{
  const target=point(marker(selected));
  camera.position.copy(target).add(vec(0,4,-6));camera.lookAt(target);hot=true;
};
$('resetMarker').onclick=()=>editMarker(model.markers[selected]);
$('transform').onsubmit=e=>{
  e.preventDefault();
  editMarker(fields.map((f,i)=>f.dataset.shown===f.value?marker(selected)[i]:f.valueAsNumber));
};
$('objectMode').onclick=()=>selectTool('objects');
$('terrainMode').onclick=()=>selectTool('fly');
$('sceneMode').onclick=()=>selectTool('scene');
$('pickMode').onchange=()=>{hierarchy.clear();canvas.focus()};
function buildRoute(){
  releaseRoute();
  const pts=model.route.map(n=>point(marker(n)).add(vec(0,.27,0)));
  if(model.demo){
    course=new T.CatmullRomCurve3(pts,true);
    $('course').textContent=Math.round(course.getLength())+' units · '+model.route.filter(n=>model.types[n]==='Gate').length+' gates';
  }
  const line=new T.LineLoop(new T.BufferGeometry().setFromPoints(pts),new T.LineDashedMaterial({color:0x42ffde,dashSize:.7,gapSize:.32,transparent:true,opacity:.92}));
  line.computeLineDistances();route.add(line);
  model.route.forEach((name,i)=>{
    const main=/^cp_\d+$/.test(name);
    const pin=new T.Mesh(new T.SphereGeometry(main?.24:.12,12,8),new T.MeshBasicMaterial({color:main?0xffbe35:0x3efad5}));
    pin.position.copy(pts[i]);route.add(pin);
    if(!main)return;
    const dir=pts[(i+1)%pts.length].clone().sub(pts[(i+pts.length-1)%pts.length]);
    const across=vec(-dir.z,0,dir.x).normalize().multiplyScalar(2.2);
    const a=pts[i].clone().sub(across),b=pts[i].clone().add(across);
    const shape=new T.BufferGeometry().setFromPoints([a,a.clone().add(vec(0,1.5,0)),b.clone().add(vec(0,1.5,0)),b]);
    route.add(new T.Line(shape,new T.LineBasicMaterial({color:0xffba24})));
  });
}
function applyIndices(){
  geometry.setIndex($('coll').checked?collisionIndices:fullIndices);
  wire.visible=$('wire').checked;route.visible=$('route').checked&&!riding&&!car;
  shapes.visible=$('shapes').checked;
  shapeLines.visible=shapes.visible&&wire.visible;
  $('opacity').disabled=!shapes.visible;
  shapeMaterial.opacity=Number($('opacity').value)/100;
  $('opacityValue').textContent=$('opacity').value+'%';
  const textured=!!surfaces && $('textures').checked;
  display.visible=!textured;
  if(surfaces){
    surfaces.mesh.visible=textured;
    surfaces.update($('coll').checked,$('lights').checked);
  }
  $('lights').disabled=!textured;
  renderer.shadowMap.enabled=model.demo?$('lights').checked:!textured;
  renderer.shadowMap.needsUpdate=true;
}
async function loadSurfaces(){
  surfaceLoad?.abort();
  const request=surfaceLoad=new AbortController();
  $('textureStatus').textContent='Loading textures…';
  try{
    const pedestrians=model.nativePeople?peopleView(model).catch(()=>null):null;
    const result=model.demo?await citySurfaces(model,xyz,materialNames):await fetchSurfaces(current,model,xyz,renderer,request.signal);
    const view=await pedestrians;
    if(request.signal.aborted){view?.dispose();result.dispose();return}
    people=view;
    if(people)scene.add(people.mesh);
    surfaces=result;
    surfaces.view=viewBatches(surfaces.mesh.geometry,index.boxes,partIndex,surfaces.refs);
    scene.add(surfaces.mesh);
    $('textureStatus').textContent=surfaces.total+' / '+surfaces.expected+' textures loaded';
    if(model.demo)$('textureStatus').textContent+=surfaces.stock?' · '+surfaces.stock+' from RC Cars':' · fallback';
    if(model.nativePeople)$('textureStatus').textContent+=people?' · '+model.shoppers.length+' NPCs':' · NPCs unavailable';
    applyIndices();hot=true;
  }catch(err){
    if(request.signal.aborted)return;
    $('textureStatus').textContent='Textures unavailable. '+err.message;
    console.error(err);
  }
}
function remake(){
  // RC Cars and Three.js share the same world axes and triangle order.
  surfaceLoad?.abort();surfaces?.dispose();surfaces=null;people?.dispose();people=null;
  street?.dispose();street=streetMeshes(scene,model,marker);
  $('demo').hidden=!model.demo;$('playtest').hidden=!!model.demo;
  $('demoTitle').textContent=model.demo||'';
  $('driveMode').value='preview';
  $(model.demo?'cityQuick':'quick').before($('startLine'));
  $('practicePoint').hidden=!model.starts;
  $('practicePoint').replaceChildren(...(model.starts||[]).map(([name],i)=>new Option(name,String(i))));
  $('practice').hidden=!model.practice;
  driveControls();
  $('textureLabel').textContent=model.demo?'City textures':'Game textures';
  $('lightLabel').textContent=model.demo?'Shadows':'Baked lighting';
  sky.material.uniforms.night.value=!!model.night;
  scene.fog.color.setHex(model.night?0x373566:0xbed9e6);
  scene.fog.density=model.shortcuts ? .005 : model.demo ? .012 : .004;
  ambient.color.setHex(model.night?0x7797e8:0xfff9ea);
  ambient.intensity=model.night?1.05:model.district?1.34:1.66;
  sun.color.setHex(model.night?0x94bbff:0xffefcf);
  sun.intensity=model.night?1.45:model.district?3.14:2.1;
  sun.shadow.bias=model.district?-.000105:-.00055;
  sun.shadow.normalBias=model.district?.028:.06;
  const span=model.demo&&!model.shortcuts?46:102*(model.cityScale||1);
  Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span});
  sun.shadow.camera.updateProjectionMatrix();
  if(display){scene.remove(display,wire,shapes,shapeLines);geometry.dispose();shapes.geometry.dispose()}
  $('meshInfo').hidden=true;
  original=new Float32Array(model.xyz);xyz=original.slice();
  altered.clear();
  for(const [key,value] of Object.entries(project.terrain||{})){
    const i=Number(key);
    if(!Number.isInteger(i)||i<0||3*i>=xyz.length||!Array.isArray(value)||value.length!==3||!value.every(Number.isFinite)
       ||point(value).distanceTo(vec().fromArray(original,i*3))>12.001)throw Error('Invalid terrain vertex in this project.');
    point(value).toArray(xyz,i*3);altered.add(i);
  }
  changed.clear();index=meshIndex(model,xyz);
  partIndex=new Uint16Array(xyz.length/3);
  const colors=new Float32Array(xyz.length),solidFaces=[],indices=[],shapeFaces=[];
  const colorCache=new Map();
  model.parts.forEach(([name,first,num,solid,offset,nFaces,shape],part)=>{
    partIndex.fill(part,first,first+num);
    for(let i=offset;i<offset+nFaces;i++){
      const a=model.triangles[i*3],b=model.triangles[i*3+1],c=model.triangles[i*3+2];
      if(shape){shapeFaces.push(a,b,c);continue}
      const id=model.materials[i];
      if(/^(sky_up|icon_)/i.test(model.palette[id]||''))continue;
      if(!colorCache.has(id))colorCache.set(id,tint(model.palette[id]||name,solid,id));
      const color=colorCache.get(id);
      color.toArray(colors,3*a);color.toArray(colors,3*b);color.toArray(colors,3*c);
      indices.push(a,b,c);
      if(solid)solidFaces.push(a,b,c);
    }
  });
  fullIndices=new T.BufferAttribute(new Uint32Array(indices),1);
  collisionIndices=new T.BufferAttribute(new Uint32Array(solidFaces),1);
  geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  // Keep the original vertex indices for sculpting, picking and undo. Only the
  // draw lists differ, so a hidden shape cannot obscure the textured surface.
  const shell=new T.BufferGeometry();
  shell.setAttribute('position',geometry.attributes.position);
  shell.setIndex(shapeFaces);
  shapes=new T.Mesh(shell,shapeMaterial);
  shapeLines=new T.Mesh(shell,shapeWire);
  shapes.renderOrder=1;shapeLines.renderOrder=2;
  display=new T.Mesh(geometry,material);wire=new T.Mesh(geometry,wires);
  display.castShadow=display.receiveShadow=true;
  sun.target.position.copy(point(model.bounds[0]).lerp(point(model.bounds[1]),.5));
  sun.position.copy(sun.target.position).add(model.district?vec(-78,103,63):model.demo?vec(-46,126,78):vec(-80,145,60));
  applyIndices();
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();geometry.boundingSphere.radius+=15;
  shell.boundingSphere=geometry.boundingSphere;
  scene.add(display,wire,shapes,shapeLines);
  hierarchy.load(model,geometry.attributes.position,original,project.labels);
  selected='Player';$('category').value='';makePins();
  buildRoute();spawn();updateStatus();
  if(model.shortcuts&&model.cityScale===1){
    camera.position.set(13,17,14);
    camera.lookAt(-14,4.3,0);
  }
  $('stats').textContent=model.parts.length.toLocaleString('en-US')+' meshes · '+(model.triangles.length/3).toLocaleString('en-US')+' triangles';
  $('shapeCount').textContent=model.parts.filter(p=>p[6]).length;
  loadSurfaces();
}
function updateStatus(){
  const names=Object.keys(project.labels||{}).length;
  $('dirty').textContent=(dirty?'●  ':'')+altered.size+' vertices · '+Object.keys(project.changes||{}).length+' markers'+(names?' · '+names+' named':'');
  $('undo').disabled=locked()||!history.length;$('redo').disabled=locked()||!future.length;
  updateGame();
}
async function load(key,obj={}){
  if(busy)return;
  busy=true;finish();keys.clear();notice('Loading terrain…',0);
  try{
    stopRide();
    const archived=Object.hasOwn(archivedProjects,key)&&obj.source;
    const next=Object.hasOwn(examples,key)||archived?makeCity(key,obj.source):await get('scene/'+key);
    if(!next.tree||next.parts[0]?.length<9)throw Error('Restart Editor 3D.cmd to load the updated mesh data.');
    if(obj.track&&(obj.source!==next.source||obj.track!==next.track||![1,2].includes(obj.version)))throw Error('The base track has changed. Restore any active variant first.');
    for(const [id,value] of Object.entries(obj.labels||{})){
      if(!/^(0|[1-9]\d*)$/.test(id)||+id>=next.tree.length||typeof value!=='string'||value.length>80)
        throw Error('Invalid scene name in this project.');
    }
    for(const [k,v] of Object.entries(obj.changes||{})){
      if(!validMarker(next,k,v))throw Error('Invalid positions.');
    }
    for(const [key,v] of Object.entries(obj.terrain||{})){
      if(!/^\d+$/.test(key)||+key>=next.xyz.length/3||!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite)
         ||vec(...v).distanceTo(vec().fromArray(next.xyz,3*Number(key)))>12.001)throw Error('Invalid terrain edit.');
    }
    if(!!next.demo!==!!model?.demo)$('route').checked=!next.demo;
    $('track').querySelector('[data-archive]')?.remove();
    if(archived){
      const option=new Option(next.demo+' (saved project)',key);
      option.dataset.archive='';$('track').add(option);
    }
    model=next;current=key;project={...obj,changes:{...obj.changes},labels:{...obj.labels}};dirty=false;history=[];future=[];
    remake();$('toast').hidden=true;
  }catch(e){notice('Could not load track. '+e.message,0);console.error(e);fetch('scene-error').catch(()=>{})}
  finally{busy=false;$('track').value=current||'';updateGame()}
}
function spawn(){
  if(!model)return;
  stopRide();
  hot=true;
  const start=point(marker('Player')),dest=point(marker(model.route[1]));
  if(model.demo){
    if(model.shortcuts){
      if(model.cityScale<1){
        camera.position.copy(start).add(vec(-.23,.86,1.98));
        camera.lookAt(start.clone().add(vec(0,-.26,-5.7)));
      }else{
        camera.position.copy(start).add(vec(-.8,8.5,2.1));
        camera.lookAt(start.clone().add(vec(-1,-1.7,-16)));
      }
      return;
    }
    const canal=current==='City_1';
    camera.position.copy(start).add(canal?vec(-1.6,3.98,1.7):vec(0,1.38,1.7));
    camera.lookAt(vec(canal ? -.42 : model.night ? .93 : 0,2.1,canal?2:0));
    return;
  }
  const forward=dest.clone().sub(start).setY(0).normalize();
  camera.position.copy(start).addScaledVector(forward,-4).add(vec(0,3.8,0));
  camera.lookAt(start.clone().addScaledVector(forward,6).add(vec(0,.4,0)));
}
function overhead(){
  if(!model)return;
  stopRide();
  hot=true;
  const [a,b]=model.bounds;
  const center=point(a).lerp(point(b),.5);
  camera.position.copy(center);camera.position.y+=Math.max(b[0]-a[0],b[2]-a[2])*(model.demo?1.08:.92);
  camera.rotation.set(-1.569,0,0,'YXZ');
}
function drawMap(){
  const [lo,hi]=model.bounds, k=Math.min(334/(hi[0]-lo[0]),280/(hi[2]-lo[2]));
  const mx=(lo[0]+hi[0])/2,mz=(lo[2]+hi[2])/2;
  const map=(x,z)=>[185+(x-mx)*k,160+(z-mz)*k];
  ctx.clearRect(0,0,370,320);
  ctx.strokeStyle='#314753';ctx.lineWidth=1;ctx.beginPath();
  for(let i=0;i<380;i+=32){ctx.moveTo(i,0);ctx.lineTo(i,320);ctx.moveTo(0,i);ctx.lineTo(370,i)}ctx.stroke();
  ctx.strokeStyle='#73d4c2';ctx.lineWidth=4;ctx.lineJoin='round';ctx.beginPath();
  for(const n of model.route){const [x,,z]=marker(n);ctx.lineTo(...map(x,z))}
  ctx.closePath();ctx.stroke();
  if(model.shortcuts){
    ctx.save();ctx.strokeStyle='#ff835b';ctx.setLineDash([6,3]);
    for(const line of model.shortcuts){
      ctx.beginPath();for(const [x,z] of line)ctx.lineTo(...map(x,z));ctx.stroke();
    }
    ctx.restore();
  }
  for(const n of model.route.filter(n=>/^cp_\d+$/.test(n))){
    const [x,,z]=marker(n);ctx.fillStyle='#ffcb5c';ctx.beginPath();ctx.arc(...map(x,z),6,0,Math.PI*2);ctx.fill()
  }
  if(clock){
    const [x,,z]=gatePositions[nextGate];
    ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.beginPath();
    ctx.arc(...map(x,z),11,0,Math.PI*2);ctx.stroke();
  }
  const pos=car?.position||camera.position;
  ctx.save();const [cx,cy]=map(pos.x,pos.z);ctx.translate(clamp(cx,11,359),clamp(cy,10,310));
  ctx.rotate(-camera.rotation.y);ctx.fillStyle='#fff';ctx.strokeStyle='#182a32';ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(0,-16);ctx.lineTo(10,11);ctx.lineTo(0,6);ctx.lineTo(-10,11);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  $('coords').textContent='X '+pos.x.toFixed(1)+'   Y '+pos.y.toFixed(1)+'   Z '+pos.z.toFixed(1);
  mini.onclick=e=>{
    stopRide();
    const r=mini.getBoundingClientRect();
    camera.position.set(mx+((e.clientX-r.left)*370/r.width-185)/k,hi[1]+4,mz+((e.clientY-r.top)*320/r.height-160)/k);
    camera.rotation.set(-1.39,0,0,'YXZ');hot=true;
  };
}
const hints={
 fly:'Drag to look around. Fly with WASD and use Q and E to change altitude.',
 raise:'Hold the left mouse button to build a ramp or hill.',
 lower:'Hold the left mouse button to lower the surface.',
 level:'Drag to level the surface at the height of your first click.',
 push:'Drag horizontally to reshape the track.',
 reset:'Drag to restore the original surface inside the brush.'
};
function selectTool(name){
  if((name==='objects'||name==='scene')&&!model)return;
  finish();tool=name;
  const objects=tool==='objects',browsing=tool==='scene';
  $('objectMode').classList.toggle('on',objects);$('terrainMode').classList.toggle('on',!objects&&!browsing);
  $('sceneMode').classList.toggle('on',browsing);$('scenePanel').hidden=!browsing;
  $('sceneBar').hidden=$('sceneKeys').hidden=!browsing;$('flyKeys').hidden=browsing;
  document.querySelector('aside').scrollTop=0;
  document.querySelector('aside').classList.toggle('browsing',browsing);
  $('inspect').hidden=$('pins').hidden=!objects;$('sculpt').hidden=objects||browsing;
  hierarchy.setActive(browsing);
  heading.visible=objects;
  trackBrush(null);
  document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('on',b.dataset.tool===tool));
  $('hint').textContent=hints[name]||'';
  brush.material.color.setHex(name==='lower'?0xff6558:name==='reset'?0x31ffba:0xffbd3d);
  canvas.style.cursor=name==='fly'?'grab':browsing?'pointer':'crosshair';hot=true;
}
function cursor(e,move=false){
  const r=canvas.getBoundingClientRect();
  pointer.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);
  if(move&&!drag&&['scene','fly','objects'].includes(tool))hover=true;
  else hot=true;
}
function describeMesh(part){
  const [name,,,,,count,shape,parent,id]=part;
  const group=project.labels[model.tree[id][1]]||parent;
  return (shape?'Collision':'Mesh')+' #'+id+' · '+(group?group+' / ':'')+(project.labels[id]||name)+' · '+count+' triangles';
}
function listMeshes(){
  const search=$('meshSearch').value.toLowerCase().trim();
  const options=[];
  model.parts.forEach((part,index)=>{
    const text=describeMesh(part);
    if([text,part[0],part[7]].some(value=>value.toLowerCase().includes(search)))options.push(new Option(text,index));
  });
  $('meshList').replaceChildren(...options);
  $('meshList').selectedIndex=options.length?0:-1;
  $('goMesh').disabled=!options.length;
}
$('findMesh').onclick=()=>{
  if(!model||busy)return;
  finish();keys.clear();$('meshSearch').value='';listMeshes();$('finder').showModal();$('meshSearch').focus();
};
$('meshSearch').oninput=listMeshes;
$('cancelFind').onclick=()=>$('finder').close();
function goMesh(){
  if($('meshList').selectedIndex<0)return;
  const part=model.parts[Number($('meshList').value)];
  const [,first,num]=part;
  const bounds=new T.Box3().setFromArray(xyz.subarray(3*first,3*(first+num)));
  if(tool==='scene')hierarchy.select(part[8]);
  $('finder').close();
  focusParts(bounds,[part]);
}
function focusParts(bounds,parts){
  stopRide();
  if(parts.some(part=>part[6]))$('shapes').checked=true;
  if(parts.some(part=>!part[3]))$('coll').checked=false;
  applyIndices();
  const center=bounds.getCenter(vec());
  const distance=Math.max(1.4,bounds.getSize(vec()).length()*1.08/Math.min(1,camera.aspect));
  camera.position.copy(center).addScaledVector(vec(1,.68,-.44).normalize(),distance);
  camera.lookAt(center);hot=true;
  if(document.activeElement!==$('sceneTree'))canvas.focus();
}
$('meshList').ondblclick=$('goMesh').onclick=goMesh;
$('finder').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();goMesh()}};
function pick(){
  if(!model)return null;
  camera.updateMatrixWorld();ray.setFromCamera(pointer,camera);
  const near=index.nearest(ray.ray,$('coll').checked);
  const shell=shapes.visible?index.nearest(ray.ray,false,true):null;
  const partOf=hit=>model.parts[partIndex[hit.face.a]];
  const showShape=shell&&(!near||shell.distance<=near.distance+.12);
  const meshText=near?describeMesh(partOf(near)):'';
  const shapeText=showShape?describeMesh(partOf(shell)):'';
  if($('meshName').textContent!==meshText)$('meshName').textContent=meshText;
  if($('shapeInfo').textContent!==shapeText)$('shapeInfo').textContent=shapeText;
  $('meshInfo').hidden=!near&&!showShape;
  const brushActive=tool!=='fly'&&tool!=='objects'&&tool!=='scene';
  const surface=brushActive&&$('solid').checked?(near&&partOf(near)[3]?near:index.nearest(ray.ray,true)):near;
  if(shell&&(!surface||shell.distance<surface.distance))return shell;
  return surface;
}
function trackBrush(hit){
  brush.visible=ring.visible=Boolean(hit)&&tool!=='fly'&&tool!=='objects'&&tool!=='scene';
  if(!hit)return;
  brush.position.copy(hit.point);ring.position.copy(hit.point);
  brush.scale.setScalar(+$('radius').value);ring.scale.copy(brush.scale);
}
function modified(i){
  changed.add(partIndex[i]);
  const o=3*i;
  if(xyz[o]===original[o]&&xyz[o+1]===original[o+1]&&xyz[o+2]===original[o+2])altered.delete(i);
  else altered.add(i);
}
function refresh(){
  const pos=geometry.attributes.position;
  for(const id of changed){
    index.refit(id);
    const [,first,count]=model.parts[id];
    pos.addUpdateRange(first*3,count*3);
  }
  // A hidden overlay can accumulate updates until it is drawn again.
  if(pos.updateRanges.length>128){
    pos.clearUpdateRanges();
    pos.addUpdateRange(0,pos.array.length);
  }
  pos.needsUpdate=true;
  if(surfaces?.refs)surfaces.view.refreshStock(xyz,changed);
  else surfaces?.refresh(changed);
  changed.clear();
  hierarchy.updateBounds();
  if(!drag){surfaces?.contacts?.draw();renderer.shadowMap.needsUpdate=true;}
  dirty=true;updateStatus();
}
function commitSelection(before,values){
  let offset=0,changed=false;
  for(const i of before.keys()){
    const j=i*3;
    if(xyz[j]!==values[offset]||xyz[j+1]!==values[offset+1]||xyz[j+2]!==values[offset+2]){
      xyz.set(values.subarray(offset,offset+3),j);
      modified(i);changed=true;
    }
    offset+=3;
  }
  if(!changed)return;
  refresh();hot=true;
  if(!drag?.tree)recordVertices(before);
}
function sculpt(dt){
  const radius=+$('radius').value,power=+$('power').value/100;
  const push=tool==='push';
  let center,offset;
  if(push){
    ray.setFromCamera(pointer,camera);
    const target=ray.ray.intersectPlane(drag.plane,vec());
    if(!target||target.distanceTo(drag.center)>60)return;
    center=drag.center;offset=target.clone().sub(center).multiplyScalar(power);
    ring.position.copy(target);brush.position.copy(target);
  }else{
    const hit=pick();trackBrush(hit);
    if(!hit)return;
    center=hit.point;
  }
  let touched=0;
  const solidOnly=$('solid').checked||$('coll').checked;
  const isolate=$('isolate').checked;
  const area=new T.Sphere(center,radius);
  for(let part=0;part<model.parts.length;part++){
    if((solidOnly&&!model.parts[part][3])||(isolate&&part!==drag.part)||
       (!shapes.visible&&model.parts[part][6]))continue;
    if(!push&&!index.boxes[part].intersectsSphere(area))continue;
    const [,first,count]=model.parts[part];
    for(let i=first;i<first+count;i++){
      const j=i*3;
      const prev=push?drag.initial:xyz;
      let x=prev[j],y=prev[j+1],z=prev[j+2];
      const distance=((x-center.x)**2+(y-center.y)**2+(z-center.z)**2)/(radius*radius);
      if(distance>=1)continue;
      const weight=(1-distance)**2;
      if(push){
        x+=offset.x*weight;z+=offset.z*weight;
      }else if(tool==='reset'){
        x=original[j];y=original[j+1];z=original[j+2];
      }else if(tool==='level'){
        y+=(drag.center.y-y)*Math.min(1,dt*power*11*weight);
      }else{
        y+=(tool==='raise'?1:-1)*dt*power*2.7*weight;
      }
      const distanceFromStart=Math.hypot(x-original[j],y-original[j+1],z-original[j+2]);
      if(distanceFromStart>12)continue;
      if(!drag.before.has(i))drag.before.set(i,xyz.slice(j,j+3));
      xyz[j]=x;xyz[j+1]=y;xyz[j+2]=z;
      modified(i);touched++;
    }
  }
  if(touched)refresh();
}
function recordVertices(previous){
    const ops=[];
    for(const [i,before] of previous){
      const after=xyz.slice(3*i,3*i+3);
      if(before.some((v,j)=>v!==after[j]))ops.push([i,before,after]);
    }
    if(ops.length){
      remember(ops);
    }else if(!previous.size)notice('No vertices in range. Increase the radius or turn on Wireframe.');
    updateStatus();
}
function finish(){
  if(drag?.tree)handles.end();
  if(drag?.name){
    const after=marker(drag.name);
    if(drag.start.some((v,i)=>v!==after[i]))remember({name:drag.name,before:drag.start,after});
  }
  if(drag?.before){recordVertices(drag.before);surfaces?.contacts?.draw();renderer.shadowMap.needsUpdate=true;hot=true}
  drag=null;
}
function replay(redo=false){
  if(!model||locked())return;
  finish();const action=(redo?future:history).pop();
  if(!action)return;
  (redo?history:future).push(action);
  if(action.rename!==undefined){
    hierarchy.rename(action.rename,redo?action.after:action.before);dirty=true;updateStatus();
  }else if(action.name)setMarker(action.name,redo?action.after:action.before);
  else{
    for(const [i,before,after] of action){xyz.set(redo?after:before,3*i);modified(i)}
    refresh();
  }
  hot=true;
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerenter=()=>inside=true;
canvas.onpointerleave=()=>{inside=false;hot=true;trackBrush(null);$('meshInfo').hidden=true};
function startTransform(e,kind,point){
  keys.clear();
  drag=handles.begin(e,kind,point);
  if(drag){drag.wasDirty=dirty;$('meshInfo').hidden=true}
}
function cancelTransform(){
  if(drag.before){
    for(const [i,v] of drag.before){xyz.set(v,3*i);modified(i)}
    refresh();
    dirty=drag.wasDirty;
  }
  drag=null;renderer.shadowMap.needsUpdate=true;handles.end();updateStatus();hot=true;
}
$('frame').onpointerdown=e=>{
  const grip=e.target.closest('[data-grip]');
  if(!grip||drag||busy||locked()||e.button!==0)return;
  e.preventDefault();canvas.focus();canvas.setPointerCapture(e.pointerId);
  startTransform(e,grip.dataset.grip);
};
canvas.onpointerdown=e=>{
  if(!model||busy||drag||e.button===1)return;
  cursor(e);canvas.focus();canvas.setPointerCapture(e.pointerId);
  if(e.button===2||tool==='fly'){
    drag={look:true};return;
  }
  if(tool==='scene'){
    const hit=pick();
    if(e.shiftKey){
      if(locked()){notice('Restore the original track before editing.');return}
      if(!hierarchy.editable){notice('Select a group or mesh first.');return}
      startTransform(e,'move',hit?.point);
    }else if(hit){
      const id=model.parts[partIndex[hit.face.a]][8],add=e.ctrlKey||e.metaKey;
      if(add||!hierarchy.contains(id))hierarchy.select(hierarchy.pickNode(id,$('pickMode').value),add);
      if(!add&&!locked())startTransform(e,'move',hit.point);
    }else hierarchy.clear();
    return;
  }
  if(locked()){notice('Restore the original track before editing.');return}
  const hit=pick();
  if(!hit)return;
  if(tool==='objects'){
    if(e.shiftKey){
      const kind=model.objects?.[selected];
      editMarker([hit.point.x,hit.point.y+(kind?objectHeight(kind):0),hit.point.z,marker(selected)[3]]);
    }
    return;
  }
  trackBrush(hit);
  drag={before:new Map(),center:hit.point.clone(),part:partIndex[hit.face.a],
    plane:new T.Plane(vec(0,1,0),-hit.point.y),initial:tool==='push'?xyz.slice():null};
  sculpt(.05);
};
canvas.onpointermove=e=>{
  cursor(e,true);
  if(drag?.tree){
    handles.move(e,drag);
  }else if(drag?.look){
    camera.rotation.y-=e.movementX*.004;
    camera.rotation.x=clamp(camera.rotation.x-e.movementY*.004,-1.569,1.569);
    camera.rotation.z=0;
  }
};
canvas.onlostpointercapture=finish;
canvas.onpointercancel=()=>{if(drag?.tree)cancelTransform();else finish()};
canvas.onpointerup=e=>{if(drag?.before&&tool==='push'){cursor(e);sculpt(.02)}finish()};
canvas.onwheel=e=>{
  e.preventDefault();
  if(drag?.tree)return;
  if(!['fly','scene','objects'].includes(tool)&&e.ctrlKey){$('radius').value=+$('radius').value-Math.sign(e.deltaY)*.5;sliders()}
  else camera.translateZ(Math.sign(e.deltaY)*(e.shiftKey?5:1.2));
  hot=true;
};
window.addEventListener('keydown',e=>{
  if(e.code==='F3'){e.preventDefault();if(!e.repeat)toggleMetrics();return}
  if($('guide').open||$('finder').open||$('renameDialog').open)return;
  if(car){
    if(e.target===$('practicePoint')&&e.code!=='Escape'&&e.code!=='KeyR')return;
    if(e.code==='Escape')stopRide();
    else if(e.code==='KeyC'&&!e.repeat)hood=!hood;
    else if(e.code==='KeyR'&&!e.repeat)startDrive(practice);
    else if(e.code==='Backspace'&&clock&&!e.repeat){
      try{car=driver(model,xyz,recovery,crowd,project.changes);keys.clear()}
      catch(error){notice(error.message)}
    }
    else keys.add(e.code);
    e.preventDefault();return;
  }
  if(drag?.tree){
    if(e.code==='Escape')cancelTransform();
    return;
  }
  if(tool==='scene'&&e.code==='F2'){
    e.preventDefault();keys.clear();hierarchy.askRename();return;
  }
  if(e.target.matches('input[type=number],input[type=search],select'))return;
  if(e.ctrlKey||e.metaKey){
    if(['KeyZ','KeyY','KeyS'].includes(e.code)){
      e.preventDefault();
      if(e.code==='KeyS')save();else replay(e.code==='KeyY'||e.shiftKey);
    }
    return;
  }
  if(e.code==='KeyF'&&tool==='scene'&&!hierarchy.bounds.isEmpty()){
    hierarchy.goTo();return;
  }else if(e.code==='KeyF'&&inside){
    const hit=pick();
    if(hit){camera.position.copy(hit.point).addScaledVector(camera.getWorldDirection(vec()),-6);hot=true}
  }
  if(e.code==='Escape'){
    if(tool==='scene')hierarchy.clear();else selectTool('fly');
    return;
  }
  keys.add(e.code);
});
window.onkeyup=e=>keys.delete(e.code);
window.onblur=()=>{keys.clear();finish()};
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}};
function sliders(){
  $('rad').textContent=Number($('radius').value).toLocaleString('en-US');
  $('pow').textContent=$('power').value+'%';hot=true;
}
function snapshot(){
  const terrain={};
  for(const i of altered)terrain[i]=[xyz[3*i],xyz[3*i+1],xyz[3*i+2]];
  const result={version:2,track:model.track,source:model.source,changes:project.changes,terrain};
  if(Object.keys(project.labels).length)result.labels=project.labels;
  return result;
}
function save(){
  if(!model||busy||locked())return;
  finish();
  const output=snapshot();
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(output)],{type:'application/json'}));
  link.download=current+'-3D.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  dirty=false;updateStatus();
  notice(model.demo?'City project downloaded. Reopen it with Open project.':altered.size||Object.keys(project.changes).length?'Project downloaded. Use Apply to game when ready to test.':'Project downloaded. Display names stay in the project.',5000);
}
function confirmed(){return !dirty||confirm('Discard unsaved changes?')}
function quickSpawn(){
  const target=aimedSpawn();
  if(target||!model?.demo)return target;
  return {start:marker('Player'),fallback:true};
}
function aimedSpawn(){
  const forward=camera.getWorldDirection(vec());
  if(forward.y>=0)return null;
  const hit=index.nearest(new T.Ray(camera.position,forward),$('coll').checked);
  if(!hit||!model.parts[partIndex[hit.face.a]][3]||hit.face.normal.y<.72)return null;
  const placement=clearStart(model,xyz,hit.point,forward);
  if(!placement)return null;
  const {x,y,z}=placement.point;
  const yaw=T.MathUtils.radToDeg(Math.atan2(forward.x,forward.z));
  const start=[x,y+.5,z,yaw];
  const screen=placement.point.project(camera);
  if(Math.abs(screen.x)>.98||Math.abs(screen.y)>.96||Math.abs(screen.z)>1)return null;
  return validMarker(model,'Player',start)?{start,screen,back:placement.back}:null;
}
function previewStart(){
  const button=$(model?.demo?'cityQuick':'quick');
  const show=button.matches(':hover,:focus-visible')&&!button.disabled&&!riding&&!car;
  $('target').hidden=!show;
  const placement=show&&quickSpawn();
  const {start,screen,back,fallback}=placement||{};
  if(fallback)$('target').hidden=true;
  $('target').classList.toggle('invalid',!start);
  $('target').style.left=screen?(50+50*screen.x)+'%':'50%';
  $('target').style.top=screen?(50-50*screen.y)+'%':'50%';
  if(model?.demo&&(sending||state.watching||state.active))return;
  const hint=model?.demo?'Opens minimized':'Start near view center';
  $(model?.demo?'cityStatus':'quickHint').textContent=!show?hint:fallback?'Using Player start':!start?'Aim at open ground':
    back?'Moved '+back.toFixed(1)+' back for clearance':
    'X '+start[0].toFixed(1)+'  Z '+start[2].toFixed(1)+'  ·  '+Math.round(start[3])+'°';
}
for(const event of ['pointerenter','pointerleave','focus','blur'])$('quick').addEventListener(event,previewStart);
function locked(){return !!(state.active||state.watching||sending)}
function updateGame(){
  hierarchy.setLocked(locked()||busy);
  const edited=altered.size||Object.keys(project.changes||{}).length;
  const blocked=busy||sending||state.watching||!!model?.demo;
  $('quick').disabled=blocked||!model||!!state.active;
  const active=!!state.active;
  $('cityQuick').hidden=$('installCity').hidden=active;
  $('cityWatch').hidden=$('cityRestore').hidden=!active;
  $('cityWatch').disabled=$('cityRestore').disabled=busy||sending||state.watching;
  $('cityQuick').disabled=$('installCity').disabled=busy||sending||state.watching||active;
  $('ride').disabled=busy||sending||state.watching;
  $('stockDrive').disabled=!model||$('ride').disabled;
  $('startLine').hidden=!(model?.demo||state.city);
  $('startLine').disabled=$('ride').disabled||active&&!state.city;
  $('startLine').title=active?'Launch the installed City export at its first gate. Quit to restore Player.':
    'Temporarily export this project and launch at the first gate. Quit to restore Urban 2.';
  $('driveMode').disabled=!!car||$('ride').disabled;
  $('handoff').disabled=$('ride').disabled||active;
  $('drive').disabled=$('practice').disabled=$('ride').disabled||active&&$('driveMode').value==='game';
  previewStart();
  if(model?.demo){
    if(sending)$('cityStatus').textContent='Preparing race…';
    else if(state.test||active)$('cityStatus').textContent=state.test||'Urban 2 installed · Viewing project';
  }
  $('apply').disabled=blocked||!model||!!state.active||!edited||dirty;
  $('restore').disabled=blocked||!state.active;
  $('test').disabled=blocked||!model||dirty||(!state.active&&!!edited)||
    (!!state.active&&state.active!==model?.track);
  $('save').disabled=locked()||!model;
  $('open').disabled=$('track').disabled=locked()||busy;
  $('gameStatus').textContent=sending?'Working…':state.test||
    (state.active?'Active · '+state.active:dirty?'Save before applying':edited?'Ready to apply':'Original track');
  for(const field of [...fields,$('resetMarker'),$('transform').querySelector('button')])field.disabled=locked();
}
async function syncState(){
  clearTimeout(poll);
  const previous=state;
  state=await get('status');
  if(previous.quick&&!state.quick&&!state.active){
    if(previous.before&&model?.track===previous.active&&model.source!==previous.before&&!dirty)await load(current);
    if(!state.test)notice('Quick test finished. Original track restored.');
  }
  updateStatus();
  if(state.watching)poll=setTimeout(()=>syncState().catch(report),900);
}
async function command(name,requestedStart){
  if(sending||busy||state.watching)return;
  const city=!!model?.demo;
  if(city&&!['start-installed','install-city','quick-city','restore','watch'].includes(name))return;
  const installed=name==='start-installed',quick=name==='quick'||name==='quick-city';
  const spawn=quick?(requestedStart??quickSpawn()?.start):undefined;
  if(quick&&!spawn){notice('Aim the center of the view at open ground with room for the car and a clear path ahead.');return}
  if(name==='quick-city'){
    try{driver(model,xyz,spawn)}catch(error){notice(error.message,5000);return}
  }
  if(name==='install-city'&&!confirm('Export '+model.demo+' to Urban 2? This experimental export changes the installed slot until you choose Restore Urban 2. Quit RC Cars and back up the original first.'))return;
  if(name==='apply'&&!confirm('Apply this project to '+model.track+'? Quit RC Cars first. This modifies the installed track until you restore it.'))return;
  if(name==='restore'&&!confirm('Restore the original '+state.active+'? Quit RC Cars first.'))return;
  stopRide();finish();keys.clear();
  const activeKey=[...$('track').options].find(o=>o.value.toLowerCase()+'.sb'===state.active?.toLowerCase())?.value;
  const reload=!city&&name==='restore'&&model?.source!==state.before;
  sending=true;updateStatus();
  try{
    const data={key:city?'Urban_2':current,active:state.active,spawn};
    if(installed)data.installed=state.city;
    if(city&&(quick||name==='install-city'))data.city=exportCity(model,xyz,project.changes);
    if(!city&&(quick||name==='apply'))data.project=snapshot();
    const res=await fetch(name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const response=await res.json();
    if(!res.ok)throw Error(response.error);
    state=response;
    if(name==='restore'&&reload&&activeKey)await load(activeKey);
    if(name==='watch'||quick||installed){
      await syncState();
      if((quick||installed)&&state.quick)notice(state.test||'Open RC Cars from the taskbar.',6000);
    }
    else if(name==='install-city')notice(model.demo+' installed. Play Urban 2, then quit to restore.',6000);
    else notice(name==='apply'?'Track applied. Quit the game before restoring.':'Original track restored.');
  }catch(err){
    await syncState().catch(()=>{});
    report(err);
  }finally{sending=false;updateStatus()}
}
for(const name of ['quick','apply','restore','test'])$(name).onclick=()=>command(name==='test'?'watch':name);
for(const [id,name] of Object.entries({cityQuick:'quick-city',installCity:'install-city',cityWatch:'watch',cityRestore:'restore'}))
  $(id).onclick=()=>command(name);
for(const event of ['pointerenter','pointerleave','focus','blur'])$('cityQuick').addEventListener(event,previewStart);
$('open').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file||!confirmed())return;
  try{
    const obj=JSON.parse(await file.text());
    const key=projectKey(obj.track);
    if(!key)throw Error('Track not found.');
    await load(key,obj);
  }catch(err){report(err)}
};
$('track').onchange=e=>{if(confirmed())load(e.target.value);else e.target.value=current};
$('save').onclick=save;$('spawn').onclick=spawn;$('above').onclick=overhead;
$('help').onclick=()=>{keys.clear();$('guide').showModal()};$('ok').onclick=()=>$('guide').close();
$('undo').onclick=()=>replay();$('redo').onclick=()=>replay(true);
for(const id of ['wire','coll','route','lights','textures','shapes'])$(id).onchange=()=>{
  if(model)applyIndices();
  if(id==='textures'&&$('textures').checked&&!surfaces&&model)loadSurfaces();
  hot=true;
};
$('opacity').oninput=()=>{if(model)applyIndices();hot=true};
$('radius').oninput=$('power').oninput=sliders;
$('solid').onchange=()=>hot=true;
for(const btn of document.querySelectorAll('[data-tool]'))btn.onclick=()=>selectTool(btn.dataset.tool);
let last=0,mapTime=0,painted=false,course,riding=false,distance=0;
let hood=false,editView=null;
let car=null,probe=null,floorY=0,crowd=null,practice=false,clock=null;
let gatePositions=[],nextGate=0,recovery=null;
const gateFrame=new T.Line(new T.BufferGeometry().setFromPoints([
  vec(-1.9,0,0),vec(-1.9,1.54,0),vec(1.9,1.54,0),vec(1.9,0,0)
]),new T.LineBasicMaterial({color:0xffcb43}));
gateFrame.visible=false;
scene.add(gateFrame);
function aimGate(index){
  // Some installed gates are suspended above the road. Remember where
  // the tyres crossed instead of treating the gate pivot as a spawn.
  recovery=car.spawn()??(index?recovery:marker('Player'));
  nextGate=index%gatePositions.length;
  const [x,y,z,angle]=gatePositions[nextGate];
  gateFrame.position.set(x,y,z);
  gateFrame.rotation.y=T.MathUtils.degToRad(angle);
  gateFrame.visible=true;
}
const buggy=chaseCar();
scene.add(buggy);buggy.visible=false;
function poseShoppers(){
  if(model.nativePeople){people?.update(crowd?.actors);return}
  for(const geo of [geometry,surfaces?.mesh.geometry]){
    if(!geo)continue;
    geo.attributes.position.clearUpdateRanges();
    geo.attributes.position.array=crowd?crowd.pose:xyz;
    geo.attributes.position.needsUpdate=true;
  }
  renderer.shadowMap.needsUpdate=true;
}
function stopRide(){
  if(!riding&&!car)return;
  buggy.visible=gateFrame.visible=false;clock=null;$('lapTime').hidden=true;
  document.body.classList.remove('driving');
  $('telemetry').hidden=true;
  $('stockDrive').textContent='Drive in browser';
  if(editView){
    camera.position.copy(editView.position);camera.rotation.copy(editView.rotation);
    editView=null;
  }
  if(crowd){crowd=null;poseShoppers()}
  street?.reset();
  riding=false;car=null;probe=null;keys.clear();hot=true;
  driveControls();
  $('ride').textContent='Preview lap';$('rideProgress').hidden=true;
  route.visible=$('route').checked;
}
function driveControls(){
  const native=$('driveMode').value==='game';
  $('drive').textContent=native?'Drive in RC Cars':'Drive in browser';
  $('practice').textContent=native?'Section in RC Cars':model.practice?.label||'Drive section';
  $('driveHint').textContent=native?'Opens minimized · Quit to restore Urban 2':'Drive with WASD · Esc to exit';
  $('handoff').hidden=true;
  $('driveMode').disabled=busy||sending||state.watching;
}
$('driveMode').onchange=()=>{driveControls();updateGame()};
$('drive').onclick=$('stockDrive').onclick=()=>car?stopRide():startDrive(false);
$('startLine').onclick=()=>{
  if(state.active){command('start-installed');return}
  const [x,y,z,angle]=marker(model.route.find(n=>model.types[n]==='Gate'));
  command('quick-city',[x,y+.4,z,angle]);
};
$('practice').onclick=()=>startDrive(true);
$('handoff').onclick=()=>{
  if(!car)return;
  const start=car.spawn();
  if(!start){notice('Stop on the road before starting RC Cars.');return}
  command('quick-city',start);
};
function startDrive(stunt){
  if(!model||busy||sending||state.watching)return;
  const selectedStart=model.starts?.[Number($('practicePoint').value)];
  const start=stunt?(selectedStart?.[1]||model.practice.start):marker('Player');
  if(model.demo&&$('driveMode').value==='game'){
    if(!state.active)command('quick-city',start);
    return;
  }
  stopRide();finish();keys.clear();hierarchy.clear();selectTool('scene');
  const actors=model.shoppers?.length?shoppers(model,xyz):null;
  practice=stunt;
  try{car=driver(model,xyz,start,actors,project.changes);crowd=actors}
  catch(error){notice(error.message);return}
  editView={position:camera.position.clone(),rotation:camera.rotation.clone()};
  document.body.classList.add('driving');
  $('shortcutKey').hidden=!model.shortcuts;
  $('recoverKey').hidden=practice;
  if(!practice){
    gatePositions=model.route.filter(n=>model.types[n]==='Gate').map(marker);
    clock=lapClock(gatePositions);
    aimGate(0);
  }
  $('lapTime').hidden=false;
  $('lapTime').textContent=practice?'Practice · '+($('practicePoint').selectedOptions[0]?.text||model.practice.label):'Cross the start line';
  $('telemetry').hidden=false;
  $('stockDrive').textContent='Stop driving';
  canvas.focus();route.visible=false;
  $('drive').textContent='Stop driving';
  $('driveMode').disabled=true;$('handoff').hidden=!model.demo;
  $('driveHint').textContent='WASD · R reset · Esc exit';
};
$('ride').onclick=()=>{
  if(riding){stopRide();return}
  if(!model?.demo||busy||course.getLength()<1)return;
  stopRide();finish();keys.clear();hierarchy.clear();selectTool('scene');
  probe=suspension(cityCollision(model,xyz,model.nativePeople?shoppers(model,xyz):null));floorY=marker(model.route[0])[1]-.08;
  riding=true;distance=0;route.visible=false;
  $('ride').textContent='Stop preview';$('rideProgress').hidden=false;
};
canvas.addEventListener('pointerdown',stopRide,true);
canvas.addEventListener('wheel',stopRide,true);
window.addEventListener('keydown',()=>{if(riding)stopRide()},true);
document.querySelector('aside').addEventListener('pointerdown',stopRide,true);
document.querySelector('header').addEventListener('pointerdown',stopRide,true);
function ride(dt){
  const length=course.getLength();
  let step=dt*5.5;
  while(step>0){
    const advance=Math.min(.055,step);
    const next=course.getPointAt(Math.min(1,(distance+advance)/length));
    const contact=probe(next.x,floorY,next.z,advance/5.5);
    if(contact.hit){
      stopRide();notice('Route blocked · '+contact.hit,5000);return;
    }
    floorY=contact.floor;
    distance+=advance;step-=advance;
  }
  const t=Math.min(1,distance/length);
  camera.position.copy(course.getPointAt(t));camera.position.y=floorY+.59;
  const aim=course.getPointAt((t+2.7/length)%1);
  aim.y+=.5;
  camera.lookAt(aim);
  $('rideProgress').value=t;
  if(t===1)stopRide();
}
function frame(time){
  requestAnimationFrame(frame);
  const dt=clamp((time-last)/1000,0,car ? .25 : .06);last=time;
  if(!model||busy)return;
  if(riding)ride(dt);
  else if(!car&&!hot&&!keys.size&&!drag){
    // Moving the pointer alone only changes the HTML tooltip.
    if(hover&&inside)pick();
    hover=false;
    if(mapTime>=0&&time-mapTime>70){drawMap();mapTime=-1}
    return;
  }
  hover=false;
  const speed=dt*((keys.has('ShiftLeft')||keys.has('ShiftRight'))?30:8);
  const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
  if(car){
    const hit=car.advance(dt,axis('KeyW','KeyS')||axis('ArrowUp','ArrowDown'),
      axis('KeyD','KeyA')||axis('ArrowRight','ArrowLeft'),keys.has('Space'));
    if(crowd)poseShoppers();
    street?.update(car.motion);
    car.view(camera,buggy,hood);
    const mode=buggy.visible?'Chase':'Hood';
    const contact=hit?'Blocked · '+hit:car.airborne?'Air · '+car.airTime.toFixed(2)+' s':
      keys.has('Space')?'Handbrake':car.braking?'Braking':car.speed<-.01?'Reverse':
      car.lastJump?'Ground · Last jump '+car.lastJump.toFixed(2)+' s':'Ground';
    for(const [id,value] of [['speed',Math.abs(car.speed).toFixed(1)],['traction',contact],['cameraMode','Browser / '+mode]]){
      if($(id).textContent!==value)$(id).textContent=value;
    }
    $('speedBar').value=Math.abs(car.speed);
    if(clock){
      const lap=clock(car.position,car.elapsed);
      if(nextGate!==lap.index%gatePositions.length)aimGate(lap.index);
      if(lap.index)$('lapTime').textContent=lap.elapsed.toFixed(2)+' s · '+lap.index+'/'+gatePositions.length+' gates'+
        (lap.previous===null?'':' · Last '+lap.previous.toFixed(2)+' s');
    }
    const info=hit?'Blocked · '+hit:'WASD · R reset · Esc exit';
    if($('driveHint').textContent!==info)$('driveHint').textContent=info;
  }else if(keys.size){
    camera.translateX(axis('KeyD','KeyA')*speed);
    camera.translateZ(axis('KeyS','KeyW')*speed);
    camera.position.y+=axis('KeyE','KeyQ')*speed;hot=true;
  }
  if(!$('target').hidden&&hot)previewStart();
  if(drag?.before&&!drag.tree)sculpt(dt);
  else if(hot){
    // Defer scene hover picking until the camera stops moving.
    const flying=tool==='scene'&&keys.size;
    trackBrush(inside&&!drag&&!flying?pick():null);
    hot=false;hover=!!flying;
  }
  if(tool==='objects')positionPins();
  handles.draw();
  if(mapTime<0||time-mapTime>70){drawMap();mapTime=time}
  if(model.shortcuts)scene.fog.density=camera.position.y>50 ? .001 : model.district?.009:.005;
  sky.position.copy(camera.position);
  // The sun sees a different frustum. Include every caster when the static
  // shadow map is refreshed. Ordinary frames only submit camera-visible parts.
  if(surfaces?.mesh.visible)surfaces.view.cull(camera,renderer.shadowMap.enabled&&renderer.shadowMap.needsUpdate);
  renderer.render(scene,camera);measureFrame(time);
  if(!painted){
    painted=true;
    fetch('ready').catch(()=>{});
  }
}
function projectKey(track){
  return [...Array.from($('track').options,o=>o.value),...Object.keys(archivedProjects)]
    .find(k=>k.toLowerCase()+'.sb'===track?.toLowerCase());
}
async function init(){
  const {maps,initial,materials}=await get('catalog');
  materialNames=materials;
  for(const name of maps)$('track').add(new Option(name.replace('_',' '),name));
  const demos=document.createElement('optgroup');demos.label='Amsterdam · Examples';
  for(const [key,title] of Object.entries(examples)){
    demos.append(new Option(key.replace('_',' ')+' · '+title,key));
  }
  $('track').append(demos);
  await syncState();
  // A requested City project can be previewed alongside its installed
  // export. Keep the active slot locked and its restore controls available.
  const initialProject=state.active&&state.city!==initial?.track?null:initial;
  const track=initialProject?.track||state.active;
  const key=projectKey(track)||maps[0];
  sliders();
  await load(key,initialProject||{});
  selectTool(model?'scene':'fly');
  requestAnimationFrame(frame);
}
init().catch(report);
