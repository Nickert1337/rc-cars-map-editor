import {buildCanal} from './canal.js';
import {buildDistrict} from './district.js';
import * as T from '../three.module.min.js';
import {randomStream,stockName} from './city-art.js';

export const examples={City_1:'Canal Loop'};
// Only existing project files can request the retired generators.
export const archivedProjects={
  City_2:'Market Square',
  City_3:'Last Tram'
};

const PI=Math.PI, cream='#f6e5c4',iron='#233239',red='#bc4434',gold='#ecaa43',wood='#956035';
const vector=(...v)=>new T.Vector3(...v);
const names=['DE KROON','BLOEMEN','DE KADE','KOFFIE','HET ANKER','BROOD','FIETSEN','DE MOLEN'];
const walls=['#ae6043','#994338','#594140','#d18c56','#743f36','#785044','#c97145','#51444a'];
const trim=['#19534e','#763f31','#27465a','#395149','#2c465c','#92382e'];

// Small repeated details share sphere vertices except at texture seams.
function indexedSphere(){
  const sphere=new T.IcosahedronGeometry(1,0),indices=[],unique=new Map(),vertices=[];
  const attr=sphere.attributes;
  for(let i=0;i<attr.position.count;i++){
    const p=vector().fromBufferAttribute(attr.position,i);
    const key=[p.x,p.y,p.z,attr.uv.getX(i),attr.uv.getY(i)].join('/');
    if(!unique.has(key)){unique.set(key,vertices.length);vertices.push(i)}
    indices.push(unique.get(key));
  }
  for(const [name,attribute] of Object.entries(attr)){
    const values=[];
    for(const i of vertices)values.push(...attribute.array.subarray(i*attribute.itemSize,(i+1)*attribute.itemSize));
    sphere.setAttribute(name,new T.Float32BufferAttribute(values,attribute.itemSize));
  }
  sphere.setIndex(indices);sphere.computeVertexNormals();
  return sphere;
}

// Keep the start as one editable object with stable vertex and tree IDs.
// Only the posts and overhead sign should participate in vehicle contacts.
export function drivingParts(model){
  if(!model.startSplit)return model.parts;
  const {index,vertex,face,paintFirst}=model.startSplit;
  const parts=model.parts.slice();
  const [name,first,count,solid,offset,length,shape]=parts[index];
  parts.splice(index,1,
    [paintFirst?'Start paint':name,first,vertex-first,!paintFirst&&solid,offset,face-offset,shape],
    [paintFirst?name:'Start paint',vertex,first+count-vertex,paintFirst&&solid,face,offset+length-face,shape]);
  return parts;
}

export function exportCity(model,xyz,changes={}){
  const {track,triangles,palette,materials,uv,colors,route,stock}=model;
  const parts=drivingParts(model);
  return {track,xyz:Array.from(xyz),triangles,parts,palette,materials,uv,colors,
    markers:{...model.markers,...changes},route,stock,
    objects:model.objects,
    actors:model.nativePeople?model.shoppers.map(({kind,x,y,z,dx,dz})=>
      [kind,x,y,z,T.MathUtils.radToDeg(Math.atan2(dx,dz))]):undefined};
}

// Each object has one contiguous range in the editable position buffer.
// The local Z axis points out of the front of a facade or market stall.
export function makeCity(key,source){
  const canal=key==='City_1',market=key==='City_2',night=key==='City_3';
  if(!canal&&(!Object.hasOwn(archivedProjects,key)||!source))throw Error('Unknown example');
  const current=key+'-layout-'+(canal?15:4);
  const skyline=canal&&(!source||source===current);
  const parks=skyline||canal&&source==='City_1-layout-14';
  const run=parks||canal&&source==='City_1-layout-13';
  const fishMarket=run||canal&&source==='City_1-layout-12';
  const loose=fishMarket||canal&&source==='City_1-layout-11';
  const compact=loose||canal&&source==='City_1-layout-10';
  const abutments=compact||canal&&source==='City_1-layout-9';
  const waterfront=abutments||canal&&source==='City_1-layout-8';
  const relief=waterfront||canal&&source==='City_1-layout-7';
  const district=relief||canal&&source==='City_1-layout-6';
  const nativePeople=district||!source||source===current||canal&&source==='City_1-layout-5';
  const legacy=source===key+'-layout-1';
  const stunts=!legacy&&source!==key+'-layout-2';
  const rand=randomStream(302);
  const title=examples[key]||archivedProjects[key];
  const model={demo:title,night,nativePeople,district,relief,waterfront,abutments,cityScale:compact?.6:1,track:key+'.sb',source:nativePeople?current:key+'-layout-'+(legacy?1:stunts?3:2),
    shoppers:[],
    tree:[[title,-1]],parts:[],xyz:[],triangles:[],materials:[],palette:[],uv:[],colors:[],
    types:{},markers:{},route:[],bounds:[[-32,-4,-40],[32,30,40]]};
  const {tree,parts,xyz,triangles,materials,palette,uv,colors}=model;
  const cube=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(1,1,1,parks?6:8);
  const leaves=new T.PlaneGeometry(1,1);
  for(let i=0;i<4;i++)leaves.attributes.uv.setY(i,(1-leaves.attributes.uv.getY(i))*.80);
  const sphere=district?indexedSphere():new T.IcosahedronGeometry(1,0),wheel=new T.TorusGeometry(1,.071,4,16);
  const cone=new T.CylinderGeometry(.03,1,1,8),cap=new T.CylinderGeometry(.62,1,1,8);
  let group,frame,elevation=0;
  function at(height,draw){elevation=height;draw();elevation=0}
  const vertex=vector(),up=vector(0,1,0),color=new T.Color(),local=new T.Matrix4();
  function section(name){group=tree.push([name,0])-1}
  function splitStart(paintFirst){
    model.startSplit={index:parts.length,vertex:xyz.length/3,face:materials.length,paintFirst};
  }
  function object(name,x,z,angle,draw,solid=true){
    const first=xyz.length/3,offset=materials.length;
    const id=tree.push([name,group])-1;
    frame=new T.Matrix4().makeRotationY(angle).setPosition(x,elevation,z);
    draw();
    parts.push([name,first,xyz.length/3-first,solid,offset,materials.length-offset,false,tree[group][0],id]);
  }
  function shape(geo,x,y,z,w,h,d,tint,texture='plain',rotation=null,tile=0){
    const base=xyz.length/3,attr=geo.attributes;
    if(rotation)local.makeRotationFromQuaternion(rotation);
    else local.identity();
    local.scale(vector(w,h,d)).setPosition(x,y,z).premultiply(frame);
    color.set(tint);
    if(texture==='plain'){
      if(tint===iron)texture='steel';
      else if(tint===cream)texture='ivory';
      else if(tint===wood)texture='timber';
      else if(tint===red||tint==='#953d32')texture='redPaint';
      else if(tint==='#2778b0')texture='bluePaint';
      else if(tint==='#674530'||tint==='#77503b')texture='timber';
      else if(Math.max(w,h,d)>1.2)texture='plaster';
    }
    if(waterfront&&tint===gold&&texture!=='glow'){
      texture='steel';color.set('#f5ab36').multiplyScalar(3.2);
    }else if(waterfront&&texture==='brick'&&tint!=='#a64c32')color.multiplyScalar(2.35);
    else if(waterfront&&texture==='tiles')color.multiplyScalar(2.1);
    else if(waterfront&&texture==='woodPaint')color.multiplyScalar(1.4);
    else if(district&&texture==='brick')color.lerp(new T.Color('#fff5ed'),.52).multiplyScalar(1.38);
    else if(district&&(texture==='timber'||texture==='wood'))color.set('#e5d7c6');
    else if(texture==='setts')color.set('#fff7ed');
    else if(texture==='canopy')color.set('#e8deab').multiplyScalar(1.65);
    else if(['tarmac','gravel','wet','stone','water','tiles','masonry','concrete','redPaint','bluePaint','rust'].includes(texture))
      color.set('#fff7e7');
    else if(texture==='brick')color.lerp(new T.Color('#f6d2b5'),.34).multiplyScalar(1.75);
    else if(texture==='steel'||texture==='timber')color.lerp(new T.Color('#bdaea0'),.56);
    else if(texture==='wood'||texture==='plaster'||texture==='woodPaint')color.lerp(new T.Color('#efd6c0'),.32);
    else if(texture==='pavers')color.set('#dbd6cb');
    else if(texture==='plain')color.lerp(new T.Color('#786956'),.23);
    if(!tile&&texture==='plaster')tile=3;
    let id=palette.indexOf(texture);
    if(id===-1)id=palette.push(texture)-1;
    for(let i=0;i<attr.position.count;i++){
      vertex.fromBufferAttribute(attr.position,i).applyMatrix4(local);
      xyz.push(vertex.x,vertex.y,vertex.z);
      const shade=.76+.24*Math.min(1,Math.max(0,vertex.y)/1.8);
      colors.push(color.r*shade,color.g*shade,color.b*shade);
      const vertical=Math.abs(attr.normal.getY(i))>.9;
      const u=tile?(Math.abs(attr.normal.getX(i))>.9?d:w)/tile:1;
      const v=tile?(vertical?d:h)/tile:1;
      uv.push(attr.uv.getX(i)*u,attr.uv.getY(i)*v);
    }
    const count=geo.index?.count??attr.position.count;
    for(let i=0;i<count;i++)triangles.push(base+(geo.index?geo.index.getX(i):i));
    for(let i=0;i<count;i+=3)materials.push(id);
  }
  function box(x,y,z,w,h,d,tint,texture,tile,tilt){
    const rot=tilt?new T.Quaternion().setFromAxisAngle(vector(1,0,0),tilt):null;
    shape(cube,x,y,z,w,h,d,tint,texture,rot,tile);
  }
  function pole(x,y,z,r,h,tint,geo=cylinder,texture){
    shape(geo,x,y,z,r,h,r,tint,texture);
  }
  function rod(a,b,r,tint,texture){
    const start=vector(...a),end=vector(...b),dir=end.clone().sub(start);
    const mid=start.lerp(end,.5),length=dir.length();
    shape(cylinder,mid.x,mid.y,mid.z,r,length,r,tint,texture,
      new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
  }
  function ball(x,y,z,r,tint,sy=1,texture){
    shape(sphere,x,y,z,r,r*sy,r,tint,texture);
  }
  function board(text,x,y,z,width,height,bg){
    box(x,y,z,width,height,.09,'white','sign/'+text+'/'+bg);
  }
  function windowPane(x,y,z,w,h,lit){
    box(x,y,z,w,h,.1,'white',lit?'lit':'window');
    box(x,y-h/2,z+.025,w+.16,.095,.23,cream);
  }
  // A terrace keeps its party walls aligned. Its skyline, window rhythm
  // and street frontage vary independently from one address to the next.
  function canalHouse(index){
    const kind=(index*3+Math.floor(index/7))%5;
    const warehouse=kind===1;
    const h=[9.4,11.8,10.5,13.2,9.85,12.3,10.9][index%7];
    const finish=[['brick','#cd9479'],['brick','#754542'],['plaster','#fff2cf'],
      ['brick','#ad6248'],['plaster','#69908a'],['brick','#835e58'],
      ['plaster','#dac2a0'],['brick','#dca687']][(index*3+Math.floor(index/5))%8];
    const [wall,paint]=warehouse?['brick','#76443a']:finish;
    const accent=trim[(index*5+kind)%trim.length],stone='#dfd5ba';
    const timber=warehouse?'#174b44':accent;
    const rise=kind===4?0:kind===3?2.45:2.86;
    const beam=(x,y,u,v,z,w,d,tint)=>{
      const rot=new T.Quaternion().setFromAxisAngle(vector(0,0,1),Math.atan2(v-y,u-x));
      shape(cube,(x+u)/2,(y+v)/2,z,Math.hypot(u-x,v-y)+.045,w,d,tint,'ivory',rot);
    };
    box(0,h/2,-3,6.42,h,6,paint,wall,2.38);
    box(0,.35,.04,6.41,.7,.2,stone,'masonry',2.4);
    box(0,3.15,.095,6.45,.21,.33,stone);
    box(0,h-.08,.07,6.43,.2,.29,cream);
    for(const s of [-1,1])box(s*3.1,h/2,.095,.089,h,.1,iron);
    if(rise){
      const slope=Math.atan2(rise,3.19);
      for(const s of [-1,1]){
        const rot=new T.Quaternion().setFromAxisAngle(vector(0,0,1),-s*slope);
        shape(cube,s*1.595,h+rise/2,-3.02,Math.hypot(3.19,rise),.17,5.97,
          index%3?'#a75238':'#4a515b','tiles',rot,2.1);
      }
      // The gable closes both ends of the roof. Profiles trace half the
      // parapet from the eaves to the ridge, including the stone coping.
      const peak=[[3.2,0],[.04,rise]];
      const profile=[
        [[3.2,0],[3.2,.64],[2.65,.64],[2.65,1.31],[2,1.31],[2,1.97],[1.3,1.97],[1.3,2.65],[.74,2.65],[.74,3.29],[.04,3.29]],
        peak,
        [[3.2,0],[3.2,.47],[2.66,.56],[2.1,1.1],[1.5,1.91],[1.39,3.15],[.04,3.15]],
        [[3.2,0],[3.15,.36],[2.31,.81],[1.85,1.57],[1.55,2.51],[.89,2.94],[.04,3.08]]
      ][kind];
      function panel(path,z){
        const geometry=new T.BufferGeometry(),verts=[],uv=[],faces=[];
        for(const [x,y] of path)for(const s of [-1,1]){
          const j=verts.length/3;
          verts.push(s*x,h+y,z);uv.push(s*x/2.38,(h+y)/2.38);
          if(j%2&&j>=3&&path[(j-1)/2-1][1]!==y)faces.push(j-3,j-2,j-1,j-1,j-2,j);
        }
        geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
        geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        geometry.setIndex(faces);geometry.computeVertexNormals();
        shape(geometry,0,0,0,1,1,1,paint,wall);geometry.dispose();
      }
      panel(profile,.011);panel(peak,-6);
      for(let j=1;j<profile.length;j++){
        const [x,y]=profile[j-1],[u,v]=profile[j];
        for(const s of [-1,1])beam(s*x,h+y,s*u,h+v,.025,.15,.29,cream);
      }
      if(kind===2)box(0,h+3.26,0,3.1,.19,.39,stone);
      windowPane(0,h+.84,.089,.9,1.21,false);
      box(0,h+1.79,.65,.14,.16,1.4,iron);
      rod([0,h+1.32,.16],[0,h+1.78,1.11],.05,iron);
    }else{
      box(0,h+.11,-3,6.44,.27,6.2,iron);
      box(0,h+.36,.08,6.43,.24,.52,cream);
      for(let j=-5;j<=5;j++)box(j*.55,h+.14,.22,.21,.26,.33,stone);
    }
    const flue=h+rise*.47;
    box(1.91,flue+.5,-3.87,.65,2.18,.74,paint,wall,2.4);
    box(1.91,flue+1.63,-3.87,.82,.16,.87,stone);
    const floors=h>11?3:2,spacing=(h-3.24)/floors;
    const pair=!warehouse&&index%3===0;
    for(let j=0;j<floors;j++){
      const y=3.24+(j+.5)*spacing;
      for(const x of pair?[-1.42,1.42]:[-2,0,2]){
        if(warehouse&&x===0){
          box(0,y,.09,1.68,spacing*.86,.14,timber,'woodPaint',1.8);
          box(0,y,.18,.065,spacing*.86,.075,iron);
          for(const s of [-1,1])box(0,y+s*spacing*.31,.18,1.72,.09,.08,iron);
          box(0,y-spacing*.43,.21,1.93,.12,.58,stone);
        }else{
          const width=pair?1.52:warehouse?.92:1.2;
          const height=spacing*(warehouse?.54:.69);
          windowPane(x,y,.084,width,height,false);
          box(x,y+height/2,.107,width+.18,.115,.22,cream);
          if(pair||kind===2&&j===0)for(const s of [-1,1])
            box(x+s*(width/2+.24),y,.096,.37,height,.12,accent,'woodPaint',1.4);
        }
      }
    }
    if(warehouse){
      for(const s of [-1,1]){
        box(s*.97,1.44,.16,1.91,2.89,.16,timber,'woodPaint',2);
        for(const y of [.39,2.43])box(s*.97,y,.275,1.86,.13,.09,iron);
        windowPane(s*2.52,1.82,.16,.79,1.14,false);
      }
      board('PAKHUIS',0,3.15,.32,3.71,.56,'#24413e');
      return;
    }
    const dir=index%2?1:-1;
    const door=dir*1.98;
    box(door,1.4,.15,1.61,2.8,.2,cream);
    box(door,1.34,.27,1.32,2.69,.13,accent,'woodPaint',2);
    windowPane(door,1.94,.37,.87,.96,false);
    box(door,.095,.42,1.84,.19,.81,stone,'stone',2);
    const shop=kind===0||kind===4;
    if(shop){
      windowPane(-dir*.91,1.48,.2,3.59,2.04,false);
      board(names[index%names.length],-dir*.91,2.83,.29,4.27,.59,accent);
      box(-dir*.91,2.38,.83,4.01,.094,1.38,cream,index%2?'stripe':'woodPaint',0,.32);
      box(-dir*.91,2.09,1.46,4.03,.22,.083,accent);
    }else{
      for(const x of [-1.97,0]){
        windowPane(x*dir,1.71,.13,1.38,1.99,false);
        box(x*dir,.69,.32,1.48,.26,.43,timber,'woodPaint',1.8);
        for(let j=-2;j<=2;j++)ball(x*dir+j*.26,.91,.32,.182,j%2?'#376439':'#c53c3c');
      }
    }
  }
  function house(i){
    if(waterfront)return canalHouse(i);
    const h=10+i%3*1.35,paint=walls[i%walls.length],accent=trim[i%trim.length];
    const kind=i%4;
    box(0,h/2,-3,6.42,h,6,paint,'brick',2.45);
    box(0,1.56,.04,6.38,3.12,.18,accent,'woodPaint',3);
    box(0,.22,.11,6.38,.42,.26,'#827469');
    box(0,3.16,.11,6.5,.19,.3,cream);
    box(0,h-.06,.04,6.56,.19,.32,cream);
    for(const side of [-1,1]){
      box(side*3.1,h/2,.055,.104,h,.13,cream);
      box(side*3.06,h/2,.16,.07,h,.085,iron);
      const roofRot=new T.Quaternion().setFromAxisAngle(vector(0,0,1),-side*.68);
      shape(cube,side*1.57,h+1.18,-3,4.14,.2,6,'#a75238','tiles',roofRot,2.4);
    }
    const steps=kind===1?2:kind===2?1:5;
    for(let s=0;s<steps;s++){
      const w=kind===2?4:6.43-4.9*s/steps;
      const y=h+2.9*s/steps;
      box(0,y+1.45/steps,.02,w,2.9/steps,.23,paint,'brick',2.45);
      box(0,y+2.9/steps,.05,w+.15,.125,.32,cream);
      if(kind===1||kind===2)for(const side of [-1,1])box(side*w*.49,y+1.45/steps,.15,.13,2.9/steps,.1,cream);
    }
    if(kind===2)for(let k=0;k<4;k++)box(0,h+3+.2*k,0,3.95-k*.92,.2,.3,cream);
    box(1.95,h+1.7,-2.8,.68,2.3,.81,paint,'brick',2.4);
    box(1.95,h+2.85,-2.8,.83,.15,.93,cream);
    box(0,h+2.62,.66,.16,.16,1.21,iron);
    rod([0,h+2.12,.19],[0,h+2.6,.9],.055,iron);
    windowPane(0,h+1.02,.185,.91,1.42,night);
    const floors=h>11?3:2;
    for(let j=0;j<floors;j++)for(const x of [-2,0,2]){
      const spacing=(h-3.18)/floors;
      windowPane(x,3.18+spacing*(j+.5),.09,1.29,spacing*.71,night&&rand()>.42);
      box(x,3.18+spacing*(j+.855),.12,1.42,.09,.16,cream);
    }
    if(district&&i%4===0){
      const y=3.18+(h-3.18)/floors*.5;
      for(const x of [-2,0,2])for(const side of [-1,1])
        box(x+side*.83,y,.18,.32,2.2,.11,'#135a48','woodPaint',1.8);
      box(0,y-1.11,.34,1.44,.27,.39,'#943f2b');
      for(let j=-2;j<=2;j++)ball(j*.26,y-.91,.41,.162,j%2?'#ce3c44':'#518132',1.24);
    }
    box(-1.92,1.36,.2,1.36,2.72,.15,cream);
    box(-1.92,1.32,.29,1.18,2.64,.09,accent);
    windowPane(-1.92,1.8,.37,.79,1.15,night);
    pole(-1.53,1.1,.38,.085,.12,gold);
    windowPane(.91,1.42,.21,3.55,1.99,night);
    board(names[i%names.length],.7,2.812,.32,4.2,.52,accent);
    if(i%3!==1){
      box(.81,2.43,.86,4,.09,1.28,'white','stripe',0,.31);
      box(.81,2.115,1.45,4,.25,.075,accent);
    }
    if(i%2===0){
      box(-2.66,3.68,.74,.075,.09,1.42,iron);
      box(-2.66,3.1,1.29,.14,1.03,.86,accent);
      for(const side of [-1,1])box(-2.66+side*.08,3.1,1.29,.05,.79,.64,gold,night?'glow':'plain');
    }
  }
  function treeAt(x,z,i){
    object('Elm '+i,x,z,i,()=>{
      pole(0,1.6,0,.2,3.2,'#674530',cap);
      for(let j=0;j<5;j++){
        const a=j*2.4+i;
        const u=Math.cos(a)*1.17,v=Math.sin(a)*1.17;
        rod([0,1.67+j*.21,0],[u,3.45+j*.3,v],.093,'#77503b');
        const radius=1.48+rand()*.32;
        if(legacy)ball(u,3.88+j*.3,v,radius,'#718348',1.13);
        else for(let k=0;k<3;k++){
          const q=new T.Quaternion().setFromEuler(new T.Euler(.25*(k-1),a+k*PI/3,.16));
          shape(leaves,u,3.98+j*.41,v,radius*2.7,radius*2.6,1,'white','canopy',q);
        }
      }
      if(legacy)ball(0,5.75,0,1.63,'#7fa13f');
    });
  }
  function lamp(x,z,i){
    object('Quay lamp '+i,x,z,0,()=>{
      pole(0,.27,0,.19,.54,iron,cap);
      pole(0,1.86,0,.067,3.25,iron);
      for(const y of [.6,.72,3.08,3.24])pole(0,y,0,.115,.073,'#94754b');
      pole(0,3.54,0,.215,.56,'#ffdf95',cylinder,'glow');
      pole(0,3.9,0,.33,.23,iron,cone);
      for(const u of [-.16,.16])for(const v of [-.16,.16])box(u,3.54,v,.034,.57,.034,iron);
      ball(0,4.05,0,.077,gold);
    });
  }
  function post(x,z){
    object('Red bollard',x,z,0,()=>{
      pole(0,.43,0,.125,.86,'#953d32',cap);
      ball(0,.86,0,.085,red,.64);
      for(const h of [.46,.59,.72])for(const sign of [-1,1])
        rod([-.031,h-.033*sign,.101],[.031,h+.033*sign,.101],.011,cream);
    });
  }
  function bicycle(x,z,i){
    object('Canal bicycle '+i,x,z,PI/2+.11,()=>{
      for(const cx of [-.55,.55]){
        shape(wheel,cx,.365,0,.36,.36,.36,'#201f21');
        for(let k=0;k<6;k++){
          const a=k*PI/6,u=Math.sin(a)*.34,v=Math.cos(a)*.34;
          rod([cx-u,.365-v,0],[cx+u,.365+v,0],.006,'#bfc4bc');
        }
      }
      const rear=[-.55,.365,0],crank=[-.04,.32,0],seat=[-.18,.88,0],bars=[.35,.86,0];
      for(const [a,b] of [[rear,crank],[rear,seat],[seat,crank],[seat,bars],[crank,bars],[bars,[.55,.365,0]],[bars,[.32,1.08,0]]])
        rod(a,b,.025,i%2?iron:'#b34330');
      box(-.18,.935,0,.255,.075,.17,wood);
      box(.31,1.08,0,.064,.046,.53,iron);
      box(-.52,.766,0,.41,.035,.16,iron);
    });
  }

  function boat(x,z,i,yaw=0){
    object('Houseboat '+i,x,z,yaw,()=>{
      box(0,-1.03,0,2.38,.75,7.36,iron);
      box(0,-.71,0,2.47,.16,7.48,red);
      box(0,-.54,0,2.46,.17,7.43,wood,'wood',1.8);
      box(0,.15,-.41,2.14,1.35,5.3,'#e1d8b8','wood',2.2);
      for(const s of [-1,1])for(let j=-2;j<=1;j++){
        box(1.09*s,.23,j*1.23,.1,.76,1.1,'#305263');
        box(1.15*s,.23,j*1.23,.055,.78,.062,cream);
      }
      windowPane(0,.2,2.27,1.6,.7,false);
      box(0,.935,-.41,2.45,.23,5.61,i%2?'#326568':'#446183');
      pole(.5,1.28,-2,.12,.65,iron);
      for(let j=0;j<3;j++)ball(.5,-.32,2.72+j*.31,.22,'#446632');
    });
  }
  function bridge(z){
    object('Arched crossing',0,z,0,()=>{
      const rise=x=>.67*(1-x*x/25);
      for(let i=0;i<20;i++){
        const x=-4.75+i*.5;
        const tilt=Math.atan((rise(x+.25)-rise(x-.25))*2);
        const q=new T.Quaternion().setFromAxisAngle(vector(0,0,1),tilt);
        shape(cube,x,rise(x)-.13,0,.51/Math.cos(tilt),.26,5.4,'#c7aca0','pavers',q,4);
        for(const s of [-1,1])for(const h of [.22,.94,1.06])
          shape(cube,x,rise(x)+h,s*2.55,.51/Math.cos(tilt),.055,.073,iron,'plain',q);
      }
      for(const side of [-1,1]){
        for(let i=0;i<20;i++){
          const a=PI*(i+.5)/20;
          const q=new T.Quaternion().setFromAxisAngle(vector(0,0,1),a-PI/2);
          shape(cube,4.82*Math.cos(a),-1.6+1.86*Math.sin(a),side*2.7,.8,.45,.42,cream,'plain',q);
        }
        box(0,-.225,side*2.6,10,.45,.32,'#914a36','brick',2);
        for(let n=-10;n<=10;n++)box(n*.49,.51+rise(n*.49),side*2.55,.055,1.02,.06,iron);
      }
    });
  }
  function terrace(x,z,i){
    object('Cafe terrace '+i,x,z,0,()=>{
      pole(0,.39,0,.065,.75,iron);
      pole(0,.766,0,.59,.075,wood,cylinder,'wood');
      pole(0,1.31,0,.042,2.62,cream);
      pole(0,2.45,0,1.33,.48,i%2?red:gold,cone);
      for(const s of [-1,1]){
        box(0,.48,s*.93,.54,.08,.51,wood);
        box(0,.792,s*1.155,.54,.42,.08,wood);
        for(const v of [-1,1])box(v*.18,.24,s*.93,.061,.48,.35,iron);
      }
    });
  }
  function stall(x,z,i){
    object(['Flower stall','Fruit stall','Cheese stall'][i%3]+' '+i,x,z,x>0?-PI/2:PI/2,()=>{
      for(const a of [-1,1])for(const b of [-1,1]){
        box(a*1.89,1.05,b*.85,.082,2.1,.082,cream);
        box(a*1.89,.52,b*.85,.11,1.04,.11,wood);
      }
      const awning=[red,'#328373','#e6a739','#35577a'][i%4];
      for(let k=0;k<12;k++){
        const color=k%2?cream:awning;
        for(const s of [-1,1])box((k-5.5)*.36,2.31,s*.63,.363,.07,1.38,color,'plain',0,s*.389);
        box((k-5.5)*.36,1.947,1.26,.36,.25,.058,color);
      }
      box(0,.41,.38,4,.79,1.1,awning,'wood',2);
      box(0,.834,.38,4.16,.085,1.17,cream);
      board(['TULPEN','VERS FRUIT','KAAS'][i%3],0,.46,.98,2.1,.49,'#224538');
      for(const k of [-1,0,1]){
        box(k*1.25,1,.47,1.16,.23,.87,wood,'wood',1.5);
        for(let a=0;a<5;a++)for(let b=0;b<3;b++){
          const u=k*1.25+(a-2)*.21,v=.22+.22*b,h=1.16+rand()*.1;
          if(i%3===0){
            pole(u,h+.11,v,.022,.39,'#38733e');
            ball(u,h+.31,v,.102,[gold,'#ed5964','#fd8843'][k+1],1.43);
          }else if(i%3===1)ball(u,h,v,.132,['#dd4630',gold,'#98af32'][k+1]);
          else if(a%2===0)pole(u,h,v,.202,.16,'#ffb93d');
        }
      }
    });
  }
  function tram(){
    object('Blue tram • 14',-2.95,legacy?2:-9.5,0,()=>{
      box(0,.53,0,2.19,.86,13,'#192634');
      box(0,1.14,0,2.68,1.42,13.4,'#2778b0');
      box(0,1.44,0,2.71,.16,13.43,cream);
      box(0,2.4,0,2.65,1.53,13.35,cream);
      box(0,2.47,6.704,2.36,1.15,.1,'#152538');
      box(0,2.47,6.77,.061,1.18,.04,cream);
      box(0,.465,6.81,2.71,.19,.25,iron);
      box(0,.78,6.74,.61,.18,.064,gold);
      box(0,1.84,6.78,2.62,.052,.11,iron);
      for(let i=0;i<5;i++)box(0,.975+i*.067,6.739,.88,.03,.044,iron);
      for(const z of [-4.7,-3.3,3.3,4.7])
        rod([-1.14,.42,z],[1.14,.42,z],.41,'#161922');
      box(0,3.33,0,2.7,.38,13.44,cream);
      box(0,3.6,0,2.34,.26,12.88,'#545d70');
      board('14   CENTRAAL',0,3.26,6.81,2.16,.42,'#171c29');
      for(const s of [-1,1]){
        rod([s*.84,1.92,6.78],[s*.23,2.63,6.78],.021,iron);
        box(s*.935,.9,6.75,.42,.22,.11,'#ffdc89','glow');
        for(let i=-5;i<=5;i++){
          const door=(i===-4||i===4);
          box(s*1.337,door?1.82:2.41,i*1.18,.085,door?2.54:1.07,1.04,door?iron:'#ffce82',door?'plain':'glow');
          box(s*1.39,2.4,i*1.18,.06,1.12,.07,iron);
        }
      }
      rod([0,3.71,-1],[0,4.6,-2.2],.062,iron);
      rod([0,4.6,-2.2],[0,5.52,-1],.062,iron);
      box(0,5.52,-1,1.79,.07,.07,iron);
    });
  }
  function turn(x,z,angle,right=false){
    object('Bend marker',x,z,angle,()=>{
      box(0,.52,0,1.73,.63,.1,'white','chevrons',0,right?PI:0);
      for(const s of [-1,1])box(s*.6,.22,0,.083,.44,.08,iron);
    });
  }
  function crate(x,z,n){
    object('Produce crate '+n,x,z,n*.51,()=>{
      for(let i=0;i<3;i++)for(const s of [-1,1]){
        box(0,.1+i*.16,s*.37,.98,.134,.07,wood,'wood',1);
        box(s*.46,.1+i*.16,0,.07,.134,.72,wood,'wood',1);
      }
      for(let j=0;j<4;j++)for(let k=0;k<3;k++)
        ball((j-1.5)*.216,.45+.05*rand(),(k-1)*.201,.122,n%2?'#a1bb44':'#f18a31');
    });
  }
  function tower(){
    object('Clock tower',0,-32,0,()=>{
      box(0,7,0,5,14,5,'#b65138','brick',2.8);
      for(let i=0;i<3;i++)windowPane(0,2+i*4,2.56,1.98,2.8,night);
      for(const y of [5,9,13.8,17.4])box(0,y,0,5.44,.38,5.44,cream);
      box(0,15.6,0,4.58,3.56,4.58,iron);
      box(0,15.6,2.35,2.92,2.92,.1,'white','clock');
      pole(0,18.55,0,3.73,2.25,'#427368',cap);
      pole(0,20.54,0,1.69,2.12,cream);
      pole(0,23.41,0,2.1,3.82,'#45776f',cone);
      ball(0,25.39,0,.24,gold,1,'glow');
    });
  }

  if(canal&&(nativePeople||source==='City_1-layout-4')){
    model.source=source||current;
    if(loose)model.objects={};
    const build=run?buildDistrict:buildCanal;
    build(model,{fishMarket,parks,skyline,section,object,splitStart,at,shape,box,pole,rod,board,ball,house,treeAt,lamp,boat,
      bicycle,crate,wheel,shopper,windowPane,cap,cone,cube,leaves});
    model.stock=palette.map(name=>stockName(name,district));
    for(const geo of [cube,cylinder,sphere,wheel,cone,cap,leaves])geo.dispose();
    return model;
  }
  section('Streets and foundations');
  const street=night?'wet':canal?'gravel':'tarmac';
  const w=canal?14.5:16;
  // Short tiles give the terrain brush editable vertices across the road.
  function streetGrid(x,width){
    for(let i=0;i<8;i++)object('Paving '+(i+1),x,-28+8*i,0,()=>{
      const grid=new T.PlaneGeometry(width,8,Math.ceil(width*2),16);
      grid.rotateX(-PI/2);
      for(let k=0;k<grid.attributes.uv.count;k++){
        grid.attributes.uv.setXY(k,grid.attributes.uv.getX(k)*width/4,grid.attributes.uv.getY(k)*2);
      }
      shape(grid,0,0,0,1,1,1,night?'#7689ae':'#cfac93',street);
      grid.dispose();
    });
  }
  if(canal){
    object('Canal water',0,0,0,()=>box(0,-1.24,0,10,.08,66,'white','water',5),false);
    for(const s of [-1,1]){
      streetGrid(s*10,10);
      object('Quay wall',5.09*s,0,0,()=>{
        box(0,-1,0,.2,1.94,64,'#ac674b','masonry',2.4);
        box(0,-.064,0,.39,.14,64,cream);
      });
    }
    if(!stunts)bridge(-17);
    bridge(21);
  }else streetGrid(0,32);
  for(const s of [-1,1])object('Footway',s*(w-1.45),0,0,()=>{
    box(0,.054,0,3,.108,64,'#d7cfc2','stone',4);
    for(let j=-31;j<32;j+=2)box(-s*1.45,.085,j,.25,.17,1.97,'#bbb3a7');
  });
  for(const side of [-1,1]){
    section(side===1?'East terrace':'West terrace');
    for(let i=0;i<10;i++){
      const n=i+(side===1?2:11);
      object('Townhouse '+(i+1)+' · '+names[n%8],side*w,(i-4.5)*6.45,-side*PI/2,()=>house(n));
    }
  }
  section('Square and skyline');
  for(const side of [-1,1])for(let i=-2;i<=2;i++){
    if(i===0&&side<0)continue;
    object('Gabled house '+(i+3),i*6.45,side*32,side>0?PI:0,()=>house(7+i+side));
  }
  tower();

  section('Street furniture');
  for(const s of [-1,1]){
    for(let i=0;i<6;i++)lamp(s*(w-3.18),-26+i*10,i+1);
    for(const z of [-23,-11,1,14,26]){
      if(stunts&&night&&s<0&&(z===-11||z===1))continue;
      treeAt(s*(w-3.68),z,z+26);
    }
    for(const z of [-20,-5,9,22])bicycle(s*(w-2.42),z,z+22);
  }
  if(canal){
    section('Canal boats and railings');
    for(const side of [-1,1]){
      for(let i=-14;i<=18;i+=2)if(legacy||side>0||Math.abs(i)>7)post(5.43*side,i);
      for(const z of [-8,12])bicycle(side*5.82,z,side+z);
      for(const z of [-8,10])boat(3.43*side,z+side*2,z+side+12);
      for(const z of [-1,8])terrace(11.62*side,z,side+z);
      treeAt(side*5.81,-8,side+16);
      lamp(side*5.54,legacy||side>0?4:-12,side+10);
    }
  }
  if(market){
    section('Open-air market');
    for(const s of [-1,1]){
      for(let i=0;i<6;i++)if(legacy||!(s<0&&[1,3].includes(i)))stall(4.44*s,-14.5+i*5.7,i+(s>0?1:0));
      for(const z of [-7,7,19])terrace(12.03*s,z,z+8);
    }
    section('Festival bunting');
    const flag=new T.BufferGeometry();
    flag.setAttribute('position',new T.Float32BufferAttribute([-.23,0,0,0,-.68,0,.23,0,0],3));
    flag.setAttribute('uv',new T.Float32BufferAttribute([0,1,.5,0,1,1],2));
    flag.computeVertexNormals();
    for(let z=-20;z<22;z+=8)object('Pennant line',0,z,0,()=>{
      const sag=x=>4.35+x*x*.012;
      for(let i=-15;i<15;i++){
        rod([i,sag(i),0],[i+1,sag(i+1),0],.014,iron);
        shape(flag,i+.5,sag(i+.5),0,1,1,1,[red,gold,cream,'#3a8482'][(i+15)%4]);
      }
    },false);
    flag.dispose();
    for(let i=0;i<5;i++){
      if(!legacy&&i>0&&i<4)continue;
      const side=i%2?1:-1;
      crate(side*2.32,11-5.8*i,i);
      crate(side*1.41,11.3-5.8*i,i+1);
    }
  }
  if(night){
    section('Tramway');
    tram();
    for(const track of [-2.95,2.95]){
      object('Rails and overhead line',track,0,0,()=>{
        for(const x of [-.79,.79]){
          box(x,.008,0,.19,.015,57,'#131822');
          box(x,.02,0,.079,.014,57,'#a8bcd7');
        }
        box(0,5.54,0,.044,.04,57,iron);
      });
    }
    for(let z=-24;z<29;z+=9){
      object('Catenary wire',0,z,0,()=>box(0,5.57,0,32,.03,.032,iron));
      if(legacy||![3,12,-24].includes(z))for(const s of [-1,1])lamp(6.7*s,z,40+z);
    }
    section('Night cafes');
    for(const s of [-1,1]){
      for(let i=0;i<6;i++)object('Illuminated sign',s*14.23,-21+i*8,0,()=>{
        const tone=i%2?'#ff6485':'#43f3df';
        box(0,4.75,0,2.17,1,.24,iron);
        board(i%2?'HOTEL':'CAFE',0,4.75,.19,2,.81,i%2?'#b42a54':'#117078');
        for(const y of [4.26,5.24])box(0,y,0,2.24,.072,.29,tone,'glow');
      });
      for(const z of [-12,0,12])if(!stunts||s>0||z===12)terrace(11.9*s,z,z+13);
    }
  }
  let path=canal?
    [[8.36,10],[8.36,1],[8.36,-11],[7.6,-15.8],[5,-17,.09],[2.5,-17,.51],[0,-17,.67],[-2.5,-17,.51],[-5,-17,.09],[-8,-15.5],[-8.37,-7],[-8.37,7],[-8.37,16],[-7,20.3],[-5,21,.09],[-2.5,21,.51],[0,21,.67],[2.5,21,.51],[5,21,.09],[8.36,18]]:
    market?[[0,15],[.83,11],[-.83,5.2],[.83,-.6],[-.83,-6.4],[.83,-12.2],[0,-16],[2,-21],[6,-22],[8.7,-19],[8.58,-8],[8.5,9],[8,19],[4,23],[-2,25],[-7,24],[-7,20],[-2,19]]:
    [[2.93,17],[2.93,5],[2.93,-10],[1.2,-17],[-3,-20],[-7,-18],[-8.8,-12],[-8.8,2],[-8.8,14],[-5.5,18.3],[-2,22],[2,25],[7,26],[9.6,22],[6,18.5]];
  // Ramp ends overlap slightly so the driving surface stays continuous.
  function deck(name,a,b,width,finish='timber'){
    const [x,z,y]=a,dx=b[0]-x,dz=b[1]-z,dy=b[2]-y;
    const span=Math.hypot(dx,dz),len=Math.hypot(span,dy),tilt=-Math.atan2(dy,span);
    object(name,x+dx/2,z+dz/2,Math.atan2(dx,dz),()=>{
      box(0,y+dy/2-.078,0,width,.15,len+.11,wood,finish,1.8,tilt);
      for(const s of [-1,1]){
        box(s*(width/2-.06),y+dy/2+.065,0,.12,.16,len-(canal?2.45:.7),red,'redPaint',1.8,tilt);
        if(y+dy/2>.4)box(s*(width/2-.22),(y+dy/2)/2,0,.21,y+dy/2,.27,iron);
      }
    });
  }
  function barrier(x,z,angle,length){
    object('Chicane barrier',x,z,angle,()=>{
      box(0,.29,0,length,.58,.55,cream,'concrete',1.5);
      for(let j=0;j<6;j++)box((j-2.5)*length/6,.53,0,length/6,.18,.59,j%2?cream:red);
      for(const s of [-1,1])pole(s*(length/2-.16),.69,0,.075,.16,gold,cylinder,'glow');
    });
  }
  if(!legacy&&canal){
    if(stunts){
      section('Canal jump');
      deck('Takeoff ramp',[5.3,-17,0],[1.2,-17,1.32],4.36);
      deck('Landing ramp',[-1.2,-17,.78],[-5.65,-17,0],4.36);
      object('Freight barge',0,-17,0,()=>{
        box(0,-.96,0,2.1,1,8.7,iron);
        box(0,-.49,0,2.17,.23,8.75,red);
        box(0,-.33,0,2.12,.13,8.49,wood,'timber',1.6);
        for(const s of [-1,1]){
          box(s,-.18,0,.1,.29,8.56,cream);
          for(let i=-3;i<=3;i++)
            shape(wheel,1.09*s,-.62,i,.27,.27,.27,iron,'steel',new T.Quaternion().setFromAxisAngle(up,PI/2));
        }
        box(0,.35,-3.18,1.82,1.25,1.72,'#28576a');
        windowPane(0,.58,-2.31,1.47,.56,false);
        box(0,1.04,-3.18,2,.15,1.92,cream);
        pole(.61,1.51,-3.64,.13,1,iron);
        for(const s of [-1,1])pole(s*.68,.03,3.8,.12,.61,iron);
      });
      object('Jump gantry',5.38,-17,PI/2,()=>{
        for(const s of [-1,1]){
          pole(2.28*s,1.06,0,.09,2.12,iron);
          for(let i=0;i<4;i++)pole(2.28*s,.44*i+.23,0,.098,.22,gold);
        }
        board('VOL GAS',0,2.08,0,4.7,.65,'#b2391b');
      });
    }
    section('Quay works');
    barrier(6.76,5,.13,2.77);barrier(10.03,-.53,-.19,3.04);
    barrier(6.93,-6.5,.14,3.1);barrier(-9.46,12,-.17,3.42);
    barrier(-6.83,16,.21,2.91);
    section('Floating detour');
    deck('Pontoon approach',[-8,-5.9,0],[-4.67,-5.9,.87],2.42);
    deck('Narrow pontoon',[-3.4,-4.62,.87],[-3.4,1.02,.87],2.24);
    deck('Pontoon exit',[-4.67,2.3,.87],[-8,2.3,0],2.42);
    for(const z of [-5.9,2.3]){
      object('Mooring platform',-3.4,z,0,()=>{
        box(0,.77,0,2.58,.2,2.58,wood,'timber',1.6);
        for(const s of [-1,1])pole(1.18,.08,s*.99,.14,2.56,wood);
      });
    }
    barrier(-8.66,-3.96,0,4.92);
    path=[[8.36,10],[9.36,5.1],[7.25,-.6],[9.48,-6.4],[8.46,-12],
      [7.6,-15.8],[5,-17,.09],[2.5,-17,.51],[0,-17,.67],[-2.5,-17,.51],[-5,-17,.09],
      [-8.85,-15.5],[-9,-9],[-8.04,-6.38,.05],[-6,-5.87,.55],[-4.67,-5.87,.87],
      [-3.4,-5.2,.87],[-3.4,-2,.87],[-3.4,1.54,.87],[-4.14,2.3,.84],
      [-4.67,2.3,.87],[-6,2.3,.55],[-8.08,2.62,.06],[-9.12,6.52],[-6.94,12],[-9.05,16],
      [-7,20.3],[-5,21,.09],[-2.5,21,.51],[0,21,.67],[2.5,21,.51],[5,21,.09],[8.36,18]];
    if(stunts)path.splice(5,6,[8.22,-16.43],[5.3,-17,.06],[2.6,-17,.86],
      [1.2,-17,1.32],[0,-17,1.47],[-1.2,-17,1.13],[-3.4,-17,.4],[-5.65,-17,.06]);
  }
  function underpass(z,i){
    object('Drive-through stall '+(i+1),-4.44,z,PI/2,()=>{
      for(const a of [-1,1])for(const b of [-1,1])
        box(a*1.72,1.12,b*.97,.13,2.24,.13,wood);
      box(0,1.02,0,3.8,.15,2.14,wood,'timber',2);
      for(let j=0;j<12;j++){
        const tint=j%2?cream:i?red:'#267866';
        for(const side of [-1,1])box((j-5.5)*.34,2.42,side*.67,.343,.075,1.49,tint,'plain',0,side*.32);
        box((j-5.5)*.34,2.06,1.36,.34,.33,.06,tint);
      }
      for(const side of [-1,1]){
        board(i?'KAAS':'APPELS',0,1.23,1.1*side,2.17,.37,'#a72822');
        for(let j=-4;j<=4;j++){
          if(i)pole(j*.36,1.24,side*.47,.17,.28,gold);
          else ball(j*.36,1.25,side*.47,.16,j%2?'#be3627':'#86b434');
        }
      }
    });
  }
  function shopper(x,z,dx,dz,coat){
    if(nativePeople){
      model.shoppers.push({kind:model.shoppers.length%2?'Man':'Woman',x,y:elevation,z,dx,dz});
      return;
    }
    // Preserve vertex offsets for saved projects made with the original figures.
    const actor={part:parts.length,dx,dz,legs:[]};
    model.shoppers.push(actor);
    object('Shopper '+model.shoppers.length,x,z,Math.atan2(dx,dz),()=>{
      const skin='#d59a70';
      for(const side of [-1,1]){
        const v=xyz.length/3;
        rod([side*.15,.94,0],[side*.16,.13,0],.115,'#29394c');
        box(side*.16,.086,.061,.215,.17,.4,iron);
        actor.legs.push([v,xyz.length/3,side]);
        rod([side*.27,1.54,0],[side*.38,.96,.08],.105,coat);
        ball(side*.38,.94,.08,.096,skin);
      }
      shape(cap,0,1.23,0,.37,.77,.26,coat);
      ball(0,1.83,.035,.231,skin,1.26);
      ball(0,1.97,-.01,.248,'#553127',.87);
      ball(0,1.81,.26,.045,skin,1.17);
      box(0,1.57,.01,.5,.122,.45,gold);
      box(.425,.63,.1,.23,.47,.49,'#ba793b');
      for(const sign of [-1,1])rod([.425,.84,.1+sign*.17],[.4,.99,.1],.017,cream);
    });
  }
  function shop(){
    object('Bike shop arcade',-8.74,-6,0,()=>{
      for(const s of [-1,1]){
        const x=s*3.06;
        box(x,1.87,0,.17,3.74,13.4,'#35594c','woodPaint',2);
        for(let j=-2;j<=2;j++){
          box(x-s*.11,2.27,j*2.52,.11,1.8,2.36,'white','lit');
          for(const y of [.22,.82,1.42]){
            box(x-s*.38,y,j*2.52,.75,.095,2.47,wood);
            for(let k=-1;k<=1;k++)box(x-s*.4,y+.28,j*2.52+k*.71,.51,.47,.61,
              [red,'#154b53',gold,cream][(j+4+k+(s>0?1:0))%4]);
          }
        }
        for(const end of [-1,1]){
          box(x*.77,1.67,end*6.66,1.53,3.32,.19,iron);
          box(x*.52,1.49,end*6.7,.095,3,.24,gold,'glow');
        }
      }
      box(0,3.82,0,6.42,.24,13.73,'#573832','tiles',2);
      for(let i=-2;i<=2;i++)box(0,3.62,i*2.57,3.7,.13,.36,cream,'glow');
      board('FIETSEN',0,3.32,6.85,6.22,.81,'#176457');
      box(0,3.32,-6.85,6.22,.81,.21,'#176457');
      for(let j=0;j<13;j++)box((j-6)*.47,2.93,7.19,.47,.085,1.06,j%2?red:cream,'plain',0,.32);
    });
    object('Shop entrance',-8.74,-12.94,PI,()=>{
      board('FIETSEN',0,3.32,.08,6.22,.81,'#176457');
      for(let j=0;j<13;j++)box((j-6)*.47,2.93,.36,.47,.085,1.06,j%2?red:cream,'plain',0,.32);
    });
    for(const s of [-1,1]){
      object('Bike display',-8.74+s*1.54,-6+s*2.71,0,()=>{
        box(0,.27,0,1.76,.54,1.24,wood);
        for(const x of [-.54,.54])shape(wheel,x,.94,0,.39,.39,.39,iron);
        for(const [a,b] of [[[.54,.94],[.26,1.68]],[[.35,1.49],[-.27,1.49]],[[-.27,1.49],[-.54,.94]],
          [[-.54,.94],[-.06,.94]],[[-.06,.94],[.35,1.49]],[[-.06,.94],[-.27,1.61]]])
          rod([...a,0],[...b,0],.036,s>0?gold:red);
        box(-.27,1.63,0,.3,.085,.16,iron);
        box(.26,1.68,0,.06,.05,.57,iron);
      });
    }
  }
  if(!legacy&&market){
    if(stunts){
      section('Under the counters');
      underpass(2.6,0);underpass(-8.8,1);
      section('Market shoppers');
      shopper(-2.06,6.5,4.14,0,'#136c65');
      shopper(-10.52,-2.86,3.61,0,'#b2332a');
      shopper(6.53,10.43,4.06,0,'#38557e');
    }
    section('Loading yard');
    barrier(0,-.28,0,5.37);barrier(-8.59,-12.34,-.16,4.83);
    barrier(10.18,-10,.1,3.9);barrier(7.11,14,-.24,2.89);
    deck('Loading ramp',[8.62,-5,0],[8.62,-1.7,1.16],2.78);
    deck('Loading dock',[8.62,-1.7,1.16],[8.62,3.2,1.16],2.78);
    deck('Down ramp',[8.62,3.2,1.16],[8.62,7.23,0],2.78);
    for(let i=0;i<4;i++){crate(6.58,i*1.17-1,i);crate(10.71,i*1.17-.52,i+3)}
    for(let i=0;i<3;i++){crate(-6.85,-2.16+i*.7,i);crate(-9.64,-5.42+i*.7,i+1)}
    path=[[0,15],[.94,11],[.65,7],[-.61,3.41],[-4.42,2.6],[-8.24,1.82],
      [-9.14,-1.29],[-7.68,-5.19],[-7.67,-8.27],[-4.4,-8.8],[-1.2,-9.41],
      [.87,-12.2],[0,-16],[2,-21],[6,-22],[8.7,-19],[7.13,-10],[8.62,-5,.08],
      [8.62,-3.4,.59],[8.62,-1.7,1.16],[8.62,3.2,1.16],[8.62,5.2,.6],[8.62,7.23,.08],
      [9.84,14],[8,19],[4,23],[-2,25],[-7,24],[-7,20],[-2,19]];
  }
  if(!legacy&&night){
    section('Rail flyover');
    deck('West climb',[-9.6,7,0],[-3.77,7,2.24],3.53,'concrete');
    deck('Rail crossing',[-3.77,7,2.24],[3.77,7,2.24],3.53,'concrete');
    deck('East descent',[3.77,7,2.24],[9.6,7,0],3.53,'concrete');
    barrier(4.44,-4,.2,3.45);barrier(-.48,-10,-.27,3.06);
    barrier(4.38,-16,.18,3.73);
    if(stunts){
      section('Midnight bike shop');
      shop();
      shopper(-10.52,-6,3.47,0,'#ce4535');
    }else{
      barrier(-9.85,-9,.24,3.75);
      barrier(-6.74,-3,-.08,3.92);
    }
    barrier(7.75,16,.17,3.08);
    path=[[2.93,17],[2.37,12],[1.84,7],[2.95,1],[1.54,-4],[2.48,-10],[1.23,-16],
      [2.91,-21],[1.1,-25.1],[-4.4,-26.15],[-9.48,-20.3],[-9.84,-15],[-7.13,-9],
      [-9.83,-3],[-10.73,2],[-10.16,6.16],[-9.6,7,.1],[-6.65,7,1.18],[-3.77,7,2.24],
      [0,7,2.24],[3.77,7,2.24],[6.65,7,1.18],[9.6,7,.1],[10.49,8.48],[9.05,12.4],
      [10.26,16.3],[8.53,23.86],[3.4,26.2],[-.43,23.11],[2.55,20.05]];
    if(stunts)path.splice(11,4,[-9.2,-15],[-8.75,-12.7],[-7.68,-8.7],[-8.64,-6],
      [-9.74,-3.3],[-8.9,.7],[-10.46,2.68]);
  }
  section('Race furniture');
  object('Start line',path[0][0],path[0][1],0,()=>{
    for(let i=0;i<16;i++)for(let j=0;j<2;j++)
      box((i-7.5)*.24,.023,j*.24,.24,.012,.24,(i+j)%2?cream:iron);
    splitStart(true);
    for(const s of [-1,1]){
      pole(s*2.12,.71,0,.036,1.42,iron);
      box(s*2.12,.94,0,.25,.93,.04,'#ed5a27','glow');
      for(let i=0;i<3;i++)box(s*2.12,.66+i*.155,.027,.25,.056,.025,cream);
    }
  });
  if(canal){turn(8.13,-19.94,0);turn(-10,-17,PI/2);turn(-8.42,23.86,PI);turn(10.43,21,-PI/2)}
  if(market){turn(2,-24,0,true);turn(10.9,-19.5,-PI/2,true);turn(8,21.8,PI,true);turn(-9,22.4,PI/2,true)}
  if(night){turn(legacy?3.3:4.85,-19,0);turn(legacy?-8.26:-10.4,-22,.5);turn(-8.74,22,PI);turn(10.94,23,-PI/2)}
  for(const geo of [cube,cylinder,sphere,wheel,cone,cap,leaves])geo.dispose();
  let gate=0;
  path.forEach(([x,z,y=0],i)=>{
    const main=i%3===0,next=path[(i+1)%path.length];
    const id=main?'cp_'+(++gate):'cp_'+gate+'_'+(i%3);
    model.route.push(id);model.types[id]=main?'Gate':'Waypoint';
    model.markers[id]=[x,y+.08,z,T.MathUtils.radToDeg(Math.atan2(next[0]-x,next[1]-z))];
  });
  model.types.Player='Start';
  model.markers.Player=[path[0][0],.48,path[0][1]+2,180];
  if(stunts)model.practice=canal?{label:'Try the jump',start:[9.64,.48,-17,-90]}:
    market?{label:'Go under a stall',start:[-.95,.48,2.6,-90]}:
    {label:'Enter bike shop',start:[-8.74,.48,-16,0]};
  model.stock=palette.map(name=>stockName(name,district));
  return model;
}
