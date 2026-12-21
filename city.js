import * as T from './three.module.min.js';
import {randomStream} from './city-art.js';

export const examples={
  City_1:'Canal Loop',
  City_2:'Market Square',
  City_3:'Last Tram'
};

const PI=Math.PI, cream='#f6e5c4',iron='#233239',red='#bc4434',gold='#ecaa43',wood='#956035';
const vector=(...v)=>new T.Vector3(...v);
const names=['DE KROON','BLOEMEN','DE KADE','KOFFIE','HET ANKER','BROOD','FIETSEN','DE MOLEN'];
const walls=['#ae6043','#994338','#594140','#d18c56','#743f36','#785044','#c97145','#51444a'];
const trim=['#19534e','#763f31','#27465a','#395149','#2c465c','#92382e'];

// Each object has one contiguous range in the editable position buffer.
// The local Z axis points out of the front of a facade or market stall.
export function makeCity(key){
  const canal=key==='City_1',market=key==='City_2',night=key==='City_3';
  const rand=randomStream(302);
  const title=examples[key];
  const model={demo:title,night,track:key+'.sb',source:key+'-layout-1',
    tree:[[title,-1]],parts:[],xyz:[],triangles:[],materials:[],palette:[],uv:[],colors:[],
    types:{},markers:{},route:[],bounds:[[-32,-4,-40],[32,30,40]]};
  const {tree,parts,xyz,triangles,materials,palette,uv,colors}=model;
  const cube=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(1,1,1,8);
  const sphere=new T.IcosahedronGeometry(1,0),wheel=new T.TorusGeometry(1,.071,4,16);
  const cone=new T.CylinderGeometry(.03,1,1,8),cap=new T.CylinderGeometry(.62,1,1,8);
  let group,frame;
  const vertex=vector(),up=vector(0,1,0),color=new T.Color(),local=new T.Matrix4();
  function section(name){group=tree.push([name,0])-1}
  function object(name,x,z,angle,draw,solid=true){
    const first=xyz.length/3,offset=materials.length;
    const id=tree.push([name,group])-1;
    frame=new T.Matrix4().makeRotationY(angle).setPosition(x,0,z);
    draw();
    parts.push([name,first,xyz.length/3-first,solid,offset,materials.length-offset,false,tree[group][0],id]);
  }
  function shape(geo,x,y,z,w,h,d,tint,texture='plain',rotation=null,tile=0){
    const base=xyz.length/3,attr=geo.attributes;
    if(rotation)local.makeRotationFromQuaternion(rotation);
    else local.identity();
    local.scale(vector(w,h,d)).setPosition(x,y,z).premultiply(frame);
    color.set(tint);
    let id=palette.indexOf(texture);
    if(id===-1)id=palette.push(texture)-1;
    for(let i=0;i<attr.position.count;i++){
      vertex.fromBufferAttribute(attr.position,i).applyMatrix4(local);
      xyz.push(vertex.x,vertex.y,vertex.z);
      colors.push(color.r,color.g,color.b);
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
  function house(i){
    const h=10+i%3*1.35,paint=walls[i%walls.length],accent=trim[i%trim.length];
    const kind=i%4;
    box(0,h/2,-3,6.42,h,6,paint,'brick',2.45);
    box(0,1.56,.04,6.38,3.12,.18,accent,'wood',3);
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
        ball(u,3.88+j*.3,v,1.48+rand()*.32,['#527339','#477337','#769239','#83a746','#95aa4c'][j],1.13);
      }
      ball(0,5.75,0,1.63,'#7fa13f');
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

  function boat(x,z,i){
    object('Houseboat '+i,x,z,0,()=>{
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
    object('Blue tram • 14',-2.95,2,0,()=>{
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

  section('Streets and foundations');
  const street=night?'wet':'pavers';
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
        box(0,-1,0,.2,1.94,64,'#ac674b','brick',2.4);
        box(0,-.064,0,.39,.14,64,cream);
      });
    }
    for(const z of [-17,21])bridge(z);
  }else streetGrid(0,32);
  for(const s of [-1,1])object('Footway',s*(w-1.45),0,0,()=>{
    box(0,.054,0,3,.108,64,'#d7cfc2','pavers',6);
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
    for(const z of [-23,-11,1,14,26])treeAt(s*(w-3.68),z,z+26);
    for(const z of [-20,-5,9,22])bicycle(s*(w-2.42),z,z+22);
  }
  if(canal){
    section('Canal boats and railings');
    for(const side of [-1,1]){
      for(let i=-14;i<=18;i+=2)post(5.43*side,i);
      for(const z of [-8,12])bicycle(side*5.82,z,side+z);
      for(const z of [-8,10])boat(3.43*side,z+side*2,z+side+12);
      for(const z of [-1,8])terrace(11.62*side,z,side+z);
      treeAt(side*5.81,-8,side+16);
      lamp(side*5.54,4,side+10);
    }
  }
  if(market){
    section('Open-air market');
    for(const s of [-1,1]){
      for(let i=0;i<6;i++)stall(4.44*s,-14.5+i*5.7,i+(s>0?1:0));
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
      for(const s of [-1,1])lamp(6.7*s,z,40+z);
    }
    section('Night cafes');
    for(const s of [-1,1]){
      for(let i=0;i<6;i++)object('Illuminated sign',s*14.23,-21+i*8,0,()=>{
        const tone=i%2?'#ff6485':'#43f3df';
        box(0,4.75,0,2.17,1,.24,iron);
        board(i%2?'HOTEL':'CAFE',0,4.75,.19,2,.81,i%2?'#b42a54':'#117078');
        for(const y of [4.26,5.24])box(0,y,0,2.24,.072,.29,tone,'glow');
      });
      for(const z of [-12,0,12])terrace(11.9*s,z,z+13);
    }
  }
  const path=canal?
    [[8.36,10],[8.36,1],[8.36,-11],[7.6,-15.8],[5,-17,.09],[2.5,-17,.51],[0,-17,.67],[-2.5,-17,.51],[-5,-17,.09],[-8,-15.5],[-8.37,-7],[-8.37,7],[-8.37,16],[-7,20.3],[-5,21,.09],[-2.5,21,.51],[0,21,.67],[2.5,21,.51],[5,21,.09],[8.36,18]]:
    market?[[0,15],[.83,11],[-.83,5.2],[.83,-.6],[-.83,-6.4],[.83,-12.2],[0,-16],[2,-21],[6,-22],[8.7,-19],[8.58,-8],[8.5,9],[8,19],[4,23],[-2,25],[-7,24],[-7,20],[-2,19]]:
    [[2.93,17],[2.93,5],[2.93,-10],[1.2,-17],[-3,-20],[-7,-18],[-8.8,-12],[-8.8,2],[-8.8,14],[-5.5,18.3],[-2,22],[2,25],[7,26],[9.6,22],[6,18.5]];
  section('Race furniture');
  object('Start line',path[0][0],path[0][1],0,()=>{
    for(let i=0;i<16;i++)for(let j=0;j<2;j++)
      box((i-7.5)*.24,.023,j*.24,.24,.012,.24,(i+j)%2?cream:iron);
    for(const s of [-1,1]){
      pole(s*2.12,.71,0,.036,1.42,iron);
      box(s*2.12,.94,0,.25,.93,.04,'#ed5a27','glow');
      for(let i=0;i<3;i++)box(s*2.12,.66+i*.155,.027,.25,.056,.025,cream);
    }
  });
  if(canal){turn(8.13,-19.94,0);turn(-10,-17,PI/2);turn(-8.42,23.86,PI);turn(10.43,21,-PI/2)}
  if(market){turn(2,-24,0,true);turn(10.9,-19.5,-PI/2,true);turn(8,21.8,PI,true);turn(-9,22.4,PI/2,true)}
  if(night){turn(3.3,-19,0);turn(-8.26,-22,.5);turn(-8.74,22,PI);turn(10.94,23,-PI/2)}
  for(const geo of [cube,cylinder,sphere,wheel,cone,cap])geo.dispose();
  let gate=0;
  path.forEach(([x,z,y=0],i)=>{
    const main=i%3===0,next=path[(i+1)%path.length];
    const id=main?'cp_'+(++gate):'cp_'+gate+'_'+(i%3);
    model.route.push(id);model.types[id]=main?'Gate':'Waypoint';
    model.markers[id]=[x,y+.08,z,T.MathUtils.radToDeg(Math.atan2(next[0]-x,next[1]-z))];
  });
  model.types.Player='Start';
  model.markers.Player=[path[0][0],.48,path[0][1]+2,180];
  return model;
}
