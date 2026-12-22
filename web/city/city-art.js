import {refreshParts} from '../scene/mesh-index.js';
import * as T from '../three.module.min.js';

const installed={
  pavers:'beton',wet:'asphalt',tarmac:'asphalt',gravel:'Sand_gravel_01',
  masonry:'wall_3',brick:'wall_t2',tiles:'tile',wood:'wood_05',timber:'wood_06',
  woodPaint:'wood_board',water:'sea',canopy:'flora_7',hedge:'grass',steel:'metall',
  rust:'rust_05',concrete:'beton_2',plaster:'beton_3',stone:'floor_2',
  redPaint:'wood_red',bluePaint:'wood_blue',ivory:'wood_wight'
};

const canalSlots=['canal_setts','canal_brick','canal_oak','canal_stone'];
const districtTiles={setts:0,brick:1,wood:2,timber:2,masonry:3,stone:3};
let atlas;
async function canalMaps(){
  atlas??=fetch('canal-materials').then(async response=>{
    if(!response.ok)throw Error('Missing Canal material atlas.');
    const data=await response.arrayBuffer();
    return canalSlots.map((_,i)=>[new Uint8Array(data,i*512*512*4,512*512*4),512,512]);
  }).catch(error=>{atlas=null;throw error});
  return atlas;
}

export function stockName(name,district=false){
  if(district&&Object.hasOwn(districtTiles,name))return canalSlots[districtTiles[name]];
  if(name==='setts')return 'floor_2';
  return installed[name]||({window:'window',lit:'window',chevrons:'border',stripe:'wood_red',
    glow:'wood_wight',clock:'metall'}[name]||'wood_board');
}

let library;
async function stockMaps(names){
  if(!library)library=fetch('city-materials').then(async response=>{
    if(!response.ok)throw Error('Local City materials unavailable.');
    const data=await response.arrayBuffer(),images=new Map();
    for(let i=0;i<data.byteLength;){
      const [id,w,h]=new Uint32Array(data,i,3);
      i+=12;
      images.set(names[id],[new Uint8Array(data,i,w*h*4),w,h]);
      i+=w*h*4;
    }
    return images;
  }).catch(()=>{library=null;return new Map()});
  return library;
}

// All patterns are drawn locally. Keep random streams independent of scene layout.
export function randomStream(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

function paint(name,night){
  const rand=randomStream(823);
  const c=document.createElement('canvas');
  c.width=512;c.height=512;
  const g=c.getContext('2d');
  function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
  function bricks(w,h,road){
    rect(0,0,512,512,road?'#6c6860':'#b19e88');
    for(let j=0;j<512/h;j++)for(let i=-1;i<512/w;i++){
      const x=i*w+j%2*w/2,y=j*h;
      const a=road?135+rand()*65:170+rand()*72;
      rect(x+1,y+1,w-2,h-2,'rgb('+a+','+(a*.94)+','+(a*.9)+')');
      rect(x+2,y+2,w-5,1,'#ffffff3b');
      rect(x+2,y+h-3,w-4,2,'#19120832');
      rect(x+1,y+2,2,h-4,'#22170722');
    }
  }
  if(name==='setts'){
    // Offset courses, chipped edges and a mixture of fired clay and granite.
    rect(0,0,512,512,'#665646');
    const stone=['#977767','#9c7564','#b78e73','#a5745e','#968379','#b9937d','#aa826b'];
    for(let j=0;j<32;j++)for(let i=-1;i<16;i++){
      const x=i*32+(j%2)*16,y=j*16;
      g.beginPath();g.roundRect(x+.55,y+.65,30.9,14.8,1+rand()*2);
      g.fillStyle=stone[Math.floor(rand()*stone.length)];g.fill();
      rect(x+2,y+2,27,1,'#ffecbd67');rect(x+2,y+13,28,2,'#38252647');
      for(let k=0;k<12;k++)rect(x+rand()*29,y+rand()*13,1+rand()*6,1+rand()*4,
        k%2?'#361f1715':'#ffdba526');
    }
  }else if(name==='pavers'||name==='wet'){
    bricks(32,16,true);
    if(name==='wet'){
      for(let i=0;i<1800;i++)rect(rand()*512,rand()*512,rand()*13,1,'#bde6ff59');
    }
  }else if(name==='brick')bricks(48,16,false);
  else if(name==='tiles'){
    rect(0,0,512,512,'#59514d');
    for(let i=0;i<512;i+=32)for(let j=0;j<512;j+=48){
      const gr=g.createLinearGradient(i,j,i+31,j);
      gr.addColorStop(0,'#786159');gr.addColorStop(.4,'#ffefe5');gr.addColorStop(1,'#ad9d93');
      rect(i,j,31,45,gr);
    }
  }else if(name==='wood'){
    rect(0,0,512,512,'#d7c7af');
    for(let i=0;i<8;i++){
      rect(i*64,0,3,512,'#605043');
      for(let j=0;j<80;j++)rect(i*64+3+rand()*60,rand()*512,1,rand()*190,'#56392426');
    }
  }else if(name==='water'){
    rect(0,0,512,512,'#317779');
    for(let i=0;i<11000;i++){
      const x=rand()*512,y=rand()*512;
      rect(x,y,rand()*29,1+rand()*3,rand()>.42?'#14445043':'#a4d8c540');
      if(i%36===0)rect(x,y,rand()*9,1,'#fffbd7a6');
    }
  }else if(name==='window'||name==='lit'){
    const glow=name==='lit';
    rect(0,0,512,512,'#312b28');
    rect(9,12,494,495,'#ffefd2');
    for(const x of [30,266])for(let i=0;i<3;i++){
      const y=32+152*i;
      const gr=g.createLinearGradient(x,y,x+185,y+148);
      gr.addColorStop(0,glow?'#e98739':night?'#12223e':'#254051');
      gr.addColorStop(1,glow?'#fff5b8':night?'#344875':'#81a5b4');
      rect(x,y,214,135,gr);
      rect(x,y,214,12,'#100d223c');
      rect(x,y,8,135,'#0909274a');
      rect(x+12,y+10,45,125,'#ffffff15');
      if(glow)rect(x+155,y+12,32,123,'#a8442030');
    }
  }else if(name==='stripe'){
    rect(0,0,512,512,'#fff7dd');
    for(let i=0;i<512;i+=128)rect(i,0,64,512,'#d44532');
  }else if(name==='chevrons'){
    rect(0,0,512,512,'#14283a');
    for(let i=0;i<3;i++){
      g.beginPath();
      g.moveTo(i*170+148,30);g.lineTo(i*170+34,256);g.lineTo(i*170+148,482);
      g.strokeStyle='#ffbc35';g.lineWidth=57;g.stroke();
    }
  }else if(name==='clock'){
    rect(0,0,512,512,'#192832');
    g.translate(256,256);
    g.strokeStyle='#ffe9b7';g.lineWidth=16;
    g.beginPath();g.arc(0,0,225,0,2*Math.PI);g.stroke();
    for(let i=0;i<12;i++){rect(-6,167,12,36,'#ffe9b7');g.rotate(Math.PI/6)}
    g.rotate(-.8);rect(-10,-142,20,154,'#ffda79');
    g.rotate(1.9);rect(-8,-181,16,193,'#ffda79');
  }else if(name.startsWith('sign/')){
    const [,text,color]=name.split('/');
    rect(0,0,512,512,color);
    rect(5,18,502,476,'#ffdfaa');rect(8,28,496,456,color);
    g.fillStyle='#ffefc2';g.textAlign='center';g.textBaseline='middle';
    g.font='900 86px Georgia';g.scale(1,3.3);g.fillText(text,256,80,453);
  }else if(name==='canopy'){
    for(let i=0;i<2200;i++){
      const a=i*2.39,r=225*Math.sqrt(rand());
      rect(243+r*Math.cos(a),287+.8*r*Math.sin(a),20,22,rand()>.5?'#607035':'#40582f');
    }
  }else if(installed[name])rect(0,0,512,512,'#a69b90');
  else throw Error('Unknown city texture '+name);
  const pixels=g.getImageData(0,0,512,512);
  for(let i=0;i<pixels.data.length;i+=4){
    const grain=(rand()-.5)*24;
    for(let k=0;k<3;k++)pixels.data[i+k]+=grain;
  }
  g.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(c);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

// Streaks on the paving use the row of lamps and the tram's two headlights.
// The projected highlights shift as the camera moves past the light source.
function wetStone(shader,beamZ){
  shader.vertexShader='varying vec3 street;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>','#include <begin_vertex>\n street=position;');
  shader.fragmentShader='varying vec3 street;\n'+shader.fragmentShader.replace(
    '#include <opaque_fragment>',`
    vec2 p=street.xz;
    vec2 eye=cameraPosition.xz;
    vec2 jitter=texture2D(map,vMapUv*1.4).rg*.32;
    vec3 shine=vec3(0.);
    for(int i=0;i<7;i++){
      for(int j=0;j<2;j++){
        vec2 l=vec2(j==0?-6.7:6.7,float(i)*9.-24.);
        vec2 spec=mix(eye,l,cameraPosition.y/(max(.1,cameraPosition.y)+3.55));
        float s=length((p-spec+jitter)*vec2(2.2,.37));
        shine+=vec3(1.,.51,.14)*(.65*exp(-s*s)+.43*exp(-.24*dot(p-l,p-l)));
      }
    }
    vec2 beam=vec2(abs(p.x+2.95)-.935,p.y-(${beamZ}));
    shine+=vec3(1.,.72,.29)*1.48*exp(-beam.x*beam.x*2.-beam.y*beam.y*.15);
    outgoingLight+=shine*(.16+1.5*pow(texture2D(map,vMapUv).r,.8));
    #include <opaque_fragment>`);
}

// Small ground contacts fall below a texel of the district-wide sun map.
// Cache their soft footprints in plan view. Use separate low and high layers
// so the forklift upstairs does not darken the wharf beneath the arch.
function contactMap(model,xyz){
  const c=document.createElement('canvas');
  c.width=2048;c.height=1024;
  const g=c.getContext('2d'),map=new T.CanvasTexture(c);
  map.flipY=false;
  const props=model.parts.filter(([name])=>/^(Fish delivery van|Herring counter|Slatted fish crates|Soda can |Lost parcel|Roadworks cone|Tulip stall|Produce crate|Quayside shipment|Forklift|Coffee |Quay lamp|Canal bicycle|Overturned|Spilled|Striped trestle|Excavator$|Handcart|Quay bollard|Bend chevrons|Loose bricks|Mooring lines)/.test(name));
  const box=new T.Box3(),point=new T.Vector3();
  function draw(){
    g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
    for(const [name,first,num] of props){
      box.makeEmpty();
      for(let i=first;i<first+num;i++)box.expandByPoint(point.fromArray(xyz,i*3));
      const {min,max}=box;
      const x=(min.x+max.x)/2,z=(min.z+max.z)/2;
      g.save();
      const scale=model.cityScale,px=1024/(180*scale);
      g.translate(512+x*px+(min.y>7.5*scale?1024:0),512+z*px);
      g.scale((.38*scale+.77*(max.x-min.x))*px,(.38*scale+.77*(max.z-min.z))*px);
      const gradient=g.createRadialGradient(0,0,0,0,0,1);
      gradient.addColorStop(0,'rgba(0,0,0,.81)');
      gradient.addColorStop(.4,'rgba(0,0,0,.56)');
      gradient.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=gradient;g.fillRect(-1,-1,2,2);
      g.restore();
    }
    map.needsUpdate=true;
  }
  draw();
  return {map,draw};
}

export async function citySurfaces(model,xyz,names){
  const [images,tiles]=await Promise.all([stockMaps(names),model.district?canalMaps():null]);
  const gameMaps=new Set(),contacts=tiles?contactMap(model,xyz):null;
  // Batch by material while keeping the editor's original vertex numbers.
  const geom=new T.BufferGeometry(),batches=new Map(),maps=new Map(),materials=[];
  if(model.iceFaces){
    const mask=new Uint8Array(xyz.length/3);
    for(const f of model.iceFaces){
      for(let i=f*3;i<f*3+3;i++)mask[model.triangles[i]]=255;
    }
    geom.setAttribute('ice',new T.BufferAttribute(mask,1,true));
  }
  for(const [,,,solid,offset,count] of model.parts){
    for(let i=offset;i<offset+count;i++){
      const id=model.materials[i],key=id*2+Number(solid);
      if(!batches.has(key))batches.set(key,[]);
      batches.get(key).push(model.triangles[3*i],model.triangles[3*i+1],model.triangles[3*i+2]);
    }
  }
  const index=new Uint32Array(model.triangles.length);
  let cursor=0;
  for(const [key,indices] of batches){
    const name=model.palette[key>>1];
    if(name!=='plain'&&name!=='glow'&&!maps.has(name)){
      const local=tiles?.[districtTiles[name]];
      const pixels=local||images.get(installed[name]);
      if(pixels){
        const map=new T.DataTexture(...pixels);
        map.colorSpace=T.SRGBColorSpace;
        map.wrapS=map.wrapT=T.RepeatWrapping;
        map.generateMipmaps=true;
        map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
        map.anisotropy=8;map.needsUpdate=true;
        maps.set(name,map);if(!local)gameMaps.add(installed[name]);
      }else maps.set(name,paint(name,model.night));
    }
    const bright=['glow','lit','clock','chevrons'].includes(name)||name.startsWith('sign/');
    const Type=bright?T.MeshBasicMaterial:T.MeshLambertMaterial;
    const mat=new Type({side:T.DoubleSide,vertexColors:true,map:maps.get(name)||null});
    if(name==='canopy')mat.alphaTest=.44;
    if(tiles&&Object.hasOwn(districtTiles,name)){
      mat.bumpMap=mat.map;mat.bumpScale=name==='setts'?.017:.026;
      mat.onBeforeCompile=shader=>{
        shader.uniforms.contactMap={value:contacts.map};
        shader.vertexShader='varying vec3 site;\n'+shader.vertexShader.replace(
          '#include <begin_vertex>',`#include <begin_vertex>\n site=position/${model.cityScale.toFixed(2)};`);
        shader.fragmentShader='uniform sampler2D contactMap; varying vec3 site;\n'+shader.fragmentShader.replace(
          '#include <map_fragment>',`
          #include <map_fragment>
          vec2 weather = site.xz+site.y*vec2(.6,1.);
          float wear = texture2D(map,weather*.081).g;
          float waterline = 1.-smoothstep(-.76,.11,site.y+wear*.28);
          vec2 uvPlan=(site.xz+90.)/180.;
          uvPlan.x=.5*(uvPlan.x+step(7.5,site.y));
          float occlusion=texture2D(contactMap,uvPlan).r;
          diffuseColor.rgb *= mix(1.,occlusion,.84);
          diffuseColor.rgb *= (.88+.66*wear)*mix(vec3(1.),vec3(.31,.43,.32),waterline);`);
        if(name==='setts'&&model.iceFaces){
          shader.vertexShader='attribute float ice; varying float spill;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\n spill=ice;');
          shader.fragmentShader='varying float spill;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
            if(spill>0.){
              float frost=texture2D(map,vMapUv*1.95).g;
              float glint=pow(1.-abs(normalize(vViewPosition).y),3.);
              float wet=smoothstep(.35,1.,spill*.87+.66*frost-.13);
              vec3 haze=vec3(.17,.34,.51)*(.22+frost*1.9);
              outgoingLight=mix(outgoingLight,outgoingLight*.63+haze*(.45+glint),wet);
            }
            #include <opaque_fragment>`);
        }
      };
      mat.customProgramCacheKey=()=>name==='setts'&&model.iceFaces?'iced':'dry';
    }
    if(model.shortcuts&&model.nativePeople&&name==='water'){
      mat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float ripple = texture2D(map,vMapUv*vec2(.38,1.3)).g-.5;
          float sky = pow(1.-abs(normalize(vViewPosition).y),3.);
          outgoingLight = mix(vec3(.019,.085,.078),outgoingLight,.24)
                        + vec3(.24,.31,.36)*sky*(.9+ripple);
          #include <opaque_fragment>`);
      };
    }
    if(name==='wet')mat.onBeforeCompile=shader=>wetStone(shader,model.source.endsWith('-1')?10.4:-1.1);
    mat.userData.solid=Boolean(key&1);
    index.set(indices,cursor);
    geom.addGroup(cursor,indices.length,materials.length);cursor+=indices.length;
    materials.push(mat);
  }
  geom.setIndex(new T.BufferAttribute(index,1));
  geom.setAttribute('position',new T.BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage));
  geom.setAttribute('uv',new T.Float32BufferAttribute(model.uv,2));
  geom.setAttribute('color',new T.Float32BufferAttribute(model.colors,3));
  geom.computeVertexNormals();
  const mesh=new T.Mesh(geom,materials);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  return {mesh,contacts,total:maps.size,expected:maps.size,stock:gameMaps.size,
    refresh(changed){
      refreshParts(geom,model,changed);
    },
    update(solid){
      for(const mat of materials)mat.visible=!solid||mat.userData.solid;
    },
    dispose(){
      contacts?.map.dispose();
      mesh.removeFromParent();geom.dispose();
      for(const mat of materials)mat.dispose();
      for(const map of maps.values())map.dispose();
    }
  };
}
