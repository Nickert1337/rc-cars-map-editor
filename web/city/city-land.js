import * as T from '../three.module.min.js';

// Layout 14. Grid lines follow quays, streets and the two open stairwells.
// All dimensions are in district coordinates, before scaleDistrict.
const east=[-106,-88,-81,-77,-71,-69.65,-58.35,-54,-49,-44.58,-33.42,-30,-24,-21,-14,-9,-4,
  -1,8.5,11,16,19,24,29,31.8,38,40.5,44,47,51,55,59,64,69,74,79,84,88,94,97,108];
const south=[-96,-84,-81,-77,-72,-66,-61,-57,-54,-50,-46,-41,-38,-34,-29.2,-26,-21,-16,
  -12,-10,-6,-2,1,6,11,14,18,19,24,28,32,35,39,43,48,53,57,61,65,69,73,76,79,85,94];
function subdivide(lines){
  return lines.flatMap((v,i)=>{
    const span=lines[i+1]-v;
    const steps=i===lines.length-1?1:Math.ceil(span/4.6);
    return Array.from({length:steps},(_,j)=>j?v+span*j/steps:v);
  });
}
const xs=subdivide(east),zs=subdivide(south);
const inside=(x,z,x0,x1,z0,z1)=>x>x0&&x<x1&&z>z0&&z<z1;
function surface(x,z){
  const area=(...bounds)=>inside(x,z,...bounds);
  if(area(-44.58,-33.42,-29.2,-10)||area(-69.65,-58.35,-2,19))return null;
  if(area(-1,8.5,18,48)||area(-1,74,43,53)||area(29,38,35,43)||
    area(38,47,53,61)||area(59,88,35,43)||area(59,74,43,57)||area(88,94,-26,57)||
    area(59,88,-26,-6))return 'water';
  if(area(-81,-71,-57,43)||area(-77,-30,39,43)||area(-71,-44.58,-6,19)||
    area(-54,-33.42,-34,-6)||area(-44.58,31.8,-2,14)||area(8.5,31.8,14,43)||
    area(38,59,14,39)||area(31.8,97,-61,-26)||area(59,94,-12,-6)||
    area(94,108,-61,48)||area(59,94,57,65)||area(8.5,16,53,69))return 'pavers';
  if(area(-88,97,-61,-57)||area(-81,-77,-57,76)||area(-81,59,73,76)||
    area(-44.58,-4,28,32)||area(-4,-1,14,76)||area(-24,-21,-61,-2)||
    area(-30,-4,-16,-12)||area(38,59,11,14)||area(38,40.5,-41,18)||
    area(29,31.8,-84,-61)||area(-24,79,-81,-77)||area(51,55,53,76))return 'setts';
  return 'hedge';
}

// Ground covers the metro roof and meets the higher western streets.
// The east bank terraces down to the working port and the freight barges.
function level(x,z){
  const mix=T.MathUtils.lerp,step=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
  const relief=.36*Math.sin(x*.17+z*.09)+.31*Math.cos(z*.26-x*.08);
  const park=3.12+relief+.52*Math.sin(x*.28);
  const west=mix(4.44,park,step(-34,-13,x));
  const centre=mix(west,3.8,step(-18,1,z)*(1-step(31,45,z)));
  const north=mix(centre,2.2+relief,step(19,47,x));
  const shore=mix(north,1.14+.15*relief,step(29,45,z)*step(-10,6,x));
  const dock=mix(shore,1.05,step(40,61,x)*step(-49,-29,z));
  const town=mix(dock,2.2+.65*relief,step(56,74,z));
  if(x>=-77&&x<=-4&&z>=43&&z<=76)return 3.65;
  if(x>=-74&&x<=-33.42&&z>=-54&&z<=19)return 4.4;
  if(x>42&&x<81&&z>=-57&&z<=-38)return 4.8;
  return town;
}

export function buildLand(model,kit){
  const {object,section,shape}=kit;
  const heights=zs.map(z=>xs.map(x=>level(x,z)));
  const floor=zs.slice(0,-1).map((z,j)=>xs.slice(0,-1).map((x,i)=>surface((x+xs[i+1])/2,(z+zs[j+1])/2)));
  const cell=(lines,x)=>lines.findIndex(v=>v>x)-1;
  // Interpolation matches the diagonal used by both faces of each cell.
  function sample(x,z){
    const i=cell(xs,x),j=cell(zs,z);
    const u=(x-xs[i])/(xs[i+1]-xs[i]),v=(z-zs[j])/(zs[j+1]-zs[j]);
    return u+v<=1?[[i,j,1-u-v],[i+1,j,u],[i,j+1,v]]:
      [[i+1,j+1,u+v-1],[i,j+1,1-u],[i+1,j,1-v]];
  }
  function height(x,z){
    return sample(x,z).reduce((y,[i,j,w])=>y+heights[j][i]*w,0);
  }
  // Fit the ground below the actual banked, bumpy road. Skip the underground
  // strips between the two stairwells. The surface above them stays intact.
  let segment=0;
  for(const [,start,,,offset] of model.parts){
    if(!model.roadOffsets.has(offset))continue;
    const id=segment++;
    if(id>=13&&id<25)continue;
    const first=start*3;
    for(let n=first;n<first+3*13*(model.roadSteps+1);n+=3){
      const x=model.xyz[n],y=model.xyz[n+1],z=model.xyz[n+2];
      const delta=height(x,z)-y+.23;
      if(delta<=0)continue;
      const corners=sample(x,z);
      const norm=corners.reduce((sum,[,,w])=>sum+w*w,0);
      for(const [i,j,w] of corners)heights[j][i]-=delta*w/norm;
    }
  }

  section('Streets and parks');
  const batches=new Map();
  function quad(name,finish,a,b,c,d,wall=false){
    const key=name+finish;
    if(!batches.has(key))batches.set(key,{name,finish,v:[],uv:[],tri:[],indices:new Map()});
    const {v,uv,tri,indices}=batches.get(key);
    const tile={hedge:3.7,water:5,stone:2.45,pavers:2.6,setts:2.35,masonry:2.45}[finish];
    const [p,q,r,s]=[a,b,c,d].map(([x,y,z])=>{
      const u=wall?x+z:x,t=wall?y:-z;
      const id=[x,y,z,u,t].join('/');
      if(!indices.has(id)){
        indices.set(id,v.length/3);
        v.push(x,y,z);uv.push(u/tile,t/tile);
      }
      return indices.get(id);
    });
    tri.push(p,r,q,q,r,s);
  }
  const edges=[[0,-1,0,1],[1,0,1,3],[0,1,3,2],[-1,0,2,0]];
  const point=(i,j)=>[xs[i],heights[j][i],zs[j]];
  for(let j=0;j<zs.length-1;j++)for(let i=0;i<xs.length-1;i++){
    const finish=floor[j][i];
    if(!finish)continue;
    const x=xs[i],z=zs[j],water=finish==='water';
    const corners=[point(i,j),point(i+1,j),point(i,j+1),point(i+1,j+1)];
    if(water){
      quad('Canal water',finish,...corners.map(([x,,z])=>[x,.12,z]));
      continue;
    }
    const district=x<-30?'Station':z<-21?'Mill':x>38?'Harbour':z>43?'Clock tower':'Canal';
    let quay=false;
    for(const [dx,dz,from,to] of edges){
      const next=floor[j+dz]?.[i+dx];
      if(next==='water'){
        quay=true;
        const a=corners[to],b=corners[from];
        quad('Quay walls','masonry',a,b,[a[0],-.8,a[2]],[b[0],-.8,b[2]],true);
      }
    }
    const paving=quay?'stone':finish;
    const suffix={stone:' quay',hedge:' lawns',pavers:' pavement',setts:' walks'}[paving];
    quad(district+suffix,paving,...corners);
  }
  if(kit.skyline){
    // Continue every last terrain edge to a point under the houses. Stretch
    // the end cells to cover all four corners without overlapping strips.
    const last=xs.length-1,end=zs.length-1;
    for(let i=0;i<last;i++){
      const x0=i?xs[i]:-111,x1=i+1===last?113:xs[i+1];
      quad('North gardens','hedge',[x0,3,-101],[x1,3,-101],point(i,0),point(i+1,0));
      quad('South gardens','hedge',point(i,end),point(i+1,end),[x0,3,99],[x1,3,99]);
    }
    for(let j=0;j<end;j++){
      const z0=j?zs[j]:-101,z1=j+1===end?99:zs[j+1];
      quad('West gardens','hedge',[-111,3,z0],point(0,j),[-111,3,z1],point(0,j+1));
      quad('East gardens','hedge',point(last,j),[113,3,z0],point(last,j+1),[113,3,z1]);
    }
    for(const [side,x0,x1,z0,z1] of [
      ['North',-116,118,-106,-101],['South',-116,118,99,104],
      ['West',-116,-111,-101,99],['East',113,118,-101,99]
    ]){
      quad(side+' pavement','setts',[x0,3,z0],[x1,3,z0],[x0,3,z1],[x1,3,z1]);
    }
  }
  for(const {name,finish,v,uv,tri} of batches.values()){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(v,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setIndex(tri);geometry.computeVertexNormals();
    object(name,0,0,0,()=>shape(geometry,0,0,0,1,1,1,'#fffcf0',finish),finish!=='water');
    geometry.dispose();
  }
  // Fit each rigid planter to the highest part of its footprint.
  function pad(x,z,w,d){
    const u=[x-w,...xs.filter(t=>Math.abs(t-x)<w),x+w];
    const v=[z-d,...zs.filter(t=>Math.abs(t-z)<d),z+d];
    return .08+Math.max(...u.flatMap(a=>v.map(b=>height(a,b))));
  }
  plantStreets(kit,height);
  buildPark(kit,height);
  if(kit.skyline)buildFrontages(kit);
  return {pad};
}

// Each block has a continuous, solid street face in both the editor and
// the exported track. Local +Z points into town. The short sides end
// inside the longer rows so even a grazing view cannot see a corner seam.
function buildFrontages({section,object,shape,box}){
  section('Outer streets');
  const panel=new T.PlaneGeometry(),axis=new T.Vector3(1,0,0);
  const endWall=new T.BufferGeometry();
  endWall.setAttribute('position',new T.Float32BufferAttribute([0,0,.5,0,0,-.5,0,1,0],3));
  endWall.setAttribute('uv',new T.Float32BufferAttribute([0,0,4,0,2,1.2],2));
  endWall.computeVertexNormals();
  const paints=['#a05540','#c3a17b','#763d32','#944738','#6c4640','#bd7250','#a39078'];
  let index=0;
  for(const [side,x,z,yaw,length,count] of [
    ['North',1,-104,0,252,18],['South',1,102,Math.PI,252,18],
    ['West',-114,-1,Math.PI/2,207,14],['East',116,-1,-Math.PI/2,207,14]
  ]){
    const width=length/count;
    for(let i=0;i<count;i++){
      const along=width*(i+.5)-length/2,k=index++;
      const floors=3+(k*7+Math.floor(k/4))%3;
      const h=5.8+3.16*floors+(k%4)*.42,depth=8.6+k%3;
      object(side+' terrace '+(i+1),x+along*Math.cos(yaw),z-along*Math.sin(yaw),yaw,()=>{
        const tint=paints[(k*3+Math.floor(k/5))%paints.length];
        const wall=k%5===1?'plaster':'brick';
        box(0,(h-7)/2,-depth/2,width,h+7,depth,tint,wall,2.52);
        const ridge=k%4===0?.85:2.9;
        const slope=Math.atan2(ridge,depth/2);
        for(const sign of [-1,1]){
          const rotation=new T.Quaternion().setFromAxisAngle(axis,-Math.PI/2+sign*slope);
          shape(panel,0,h+ridge/2,-depth/2+sign*depth/4,width,Math.hypot(depth/2,ridge),
            1,k%3?'#a95338':'#4a515b','tiles',rotation,2.4);
          const end=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),sign*Math.PI/2);
          shape(endWall,sign*width/2,h,-depth/2,1,ridge,depth,tint,wall,
            sign<0?new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI):null);
          shape(panel,sign*(width/2+.065),h-1.6,-depth/2,1.42,1.88,1,'white','window',end);
        }
        shape(panel,0,h-.19,.06,width,.31,1,'#eee1c5','ivory');
        shape(panel,0,3.54,.06,width,2.88,1,'white','masonry',null,2.35);
        const door=k%3-1;
        const column=width*.305,trim=k%2?'#255b47':'#62443d';
        for(let col=-1;col<=1;col++){
          if(col===door)shape(panel,col*column,4.53,.11,2.24,3.12,1,trim,'woodPaint');
          else shape(panel,col*column,4.88,.11,2.5,1.92,1,'white','window');
        }
        shape(panel,0,6.32,.08,width,.19,1,'#eee1c5','ivory');
        if(k%3===2){
          const awning=new T.Quaternion().setFromAxisAngle(axis,1.19);
          shape(panel,0,6.17,.82,width-.78,1.68,1,trim,'woodPaint',awning,2);
          shape(panel,0,5.75,1.59,width-.78,.28,1,'#eee1c5','ivory');
        }
        for(let row=0;row<floors;row++)for(let col=-1;col<=1;col++){
          const glow=(k+row*7+col*13)%17===0;
          shape(panel,col*column,h-2.1-row*3.16,.09,k%2?1.77:2.3,2.33,1,'white',glow?'lit':'window');
        }
        if(k%3===0)box(3.9,h+2.42,-depth*.44,1.36,5.1,1.23,tint,'brick',2.4);
      });
    }
  }
  panel.dispose();endWall.dispose();
}

// Crossed foliage planes use the same local leaf texture as the street elms.
// One tapered trunk per tree keeps the avenues within the game export budget.
function plantStreets({section,object,at,pole,cap,shape,leaves,skyline},height){
  section('Tree-lined streets');
  // Both ends are hidden by the foliage and the soil.
  const trunk=skyline?new T.CylinderGeometry(.62,1,1,6,1,true):cap;
  let index=0;
  function elm(x,z,size){
    const i=++index,scale=size*(.95+.13*Math.cos(i*23.4));
    at(height(x,z)-.13,()=>object('Park elm '+i,x,z,i*2.4,()=>{
      pole(0,1.98*scale,0,.24*scale,4.35*scale,'#77503b',trunk,'timber');
      for(let j=0;j<4;j++){
        const angle=j*2.09;
        const r=j<3?1.31*scale:0;
        for(const slope of [-1,1]){
          const q=new T.Quaternion().setFromEuler(new T.Euler(.22*slope,angle+slope*.78,.12*slope));
          shape(leaves,r*Math.cos(angle),(j<3?4.47:6.16)*scale,r*Math.sin(angle),
            5.13*scale,5.08*scale,1,'white','canopy',q);
        }
      }
    }));
  }
  function line(x,z,dx,dz,count,size=1){
    for(let i=0;i<count;i++)elm(x+dx*i,z+dz*i,size);
  }
  // Towpaths, station square and tram sheds.
  line(-6,16,0,6,3,.77);
  line(-6,43,0,5.3,6,.83);
  line(2,56,0,6,3,.91);
  line(-29,-54,0,6.1,7,1.13);
  line(-72,-49,0,6.5,7);
  line(-56.2,-52,0,6,6,.91);
  line(-69,-54,7,0,6,.96);
  line(-54,3,0,6,4,.83);
  line(-49,22,6,0,2,.75);
  line(-18,-19,0,-6,6,1.05);
  line(-17,-54,0,6,3,.84);
  line(30,-55,5,0,3,.88);
  line(32,-25,-6,0,3,.89);
  line(41,-22,0,6.3,5,.88);
  line(29,-9,0,6,2,.78);
  line(47,10,6,0,3,.69);
  line(57,26,6,0,2,.62);
  line(50,66,0,6,2,.77);
  line(69,74,6,0,4,.94);
  line(87,-68,0,6,3,1.15);
  line(56,-62,7,0,4,.58);
  line(85,28,0,5,2,.72);
  for(const [x,z] of [[-12,-39],[15.5,-56],[-19,15],[-26,14],[-30,41],[-32,38],[1,-41],
    [17,-17],[7,-18],[42,6],[9,73],[57,57],[68,9],[76,19],[-52,27]])elm(x,z,.81);
  // A staggered tree belt encloses the park and breaks up the skyline.
  line(-82,-89,7.5,0,11,1.6);
  line(-96,-82,0,7.6,22,1.53);
  line(-83,61,0,-7.2,5,1.4);
  line(-74,80,7.1,0,12,1.42);
  line(13,90,7,0,12,1.22);
  line(-65,-82,8.5,0,5,1.14);
  line(41,-90,8,0,8,1.33);
  line(98,49,0,7.2,5,1.49);
  line(-71,56,6,0,4,1.05);
  line(-67,70,6,0,6,.89);
  line(-13,47,-6,0,3,.83);
  line(-12,69,-4,0,3,.94);
  if(skyline)trunk.dispose();
}

function buildPark({section,at,object,box,shape,pole,cone,ball,cube,lamp},height){
  section('Music gardens');
  const x=-29,z=59,y=height(x,z),tau=Math.PI*2;
  const ivory='#f7e5c4',iron='#233239',red='#bc4434',green='#145b51';
  // Paths sit on the level terrace. The spokes meet the outer footpaths.
  at(y,()=>object('Garden promenade',x,z,0,()=>{
    const ring=new T.RingGeometry(9,11.7,64);
    ring.rotateX(-Math.PI/2);
    const uv=ring.attributes.uv,v=ring.attributes.position;
    for(let i=0;i<v.count;i++)uv.setXY(i,v.getX(i)/2.5,v.getZ(i)/2.5);
    shape(ring,0,.045,0,1,1,1,ivory,'gravel');
    ring.dispose();
    for(const side of [-1,1]){
      box(6.76*side,.026,0,4.93,.08,2.38,ivory,'gravel',2.5);
      box(0,.026,6.76*side,2.38,.08,4.93,ivory,'gravel',2.5);
    }
    box(-29.75,.026,0,36.5,.08,2.38,ivory,'gravel',2.5);
    box(18.25,.026,0,13.54,.08,2.38,ivory,'gravel',2.5);
    box(0,.026,12.76,2.38,.08,2.63,ivory,'gravel',2.5);
    box(0,.026,-13.76,2.38,.08,4.63,ivory,'gravel',2.5);
  }));
  at(y,()=>object('Park bandstand',x,z,0,()=>{
    const base=new T.CylinderGeometry(1,1,1,8);
    for(const [h,rise,r,finish] of [[.08,.32,4.92,'masonry'],[.33,.24,4.53,'stone'],[.55,.22,4.12,'wood']])
      pole(0,h,0,r,rise,ivory,base,finish);
    for(let i=0;i<8;i++){
      const a=i*tau/8,b=a+tau/16,u=3.82*Math.sin(a),v=3.82*Math.cos(a);
      pole(u,3.16,v,.135,5.12,ivory);
      for(const h of [1.01,5.33])pole(u,h,v,.23,.7,green);
      const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),b);
      for(const h of [4.96,5.26,5.62]){
        shape(cube,3.54*Math.sin(b),h,3.54*Math.cos(b),2.95,.16,.17,ivory,'ivory',q);
      }
    }
    pole(0,5.79,0,4.98,.29,green,base);
    shape(cone,0,7.58,0,5.21,3.41,5.21,'#963e31','tiles',null,1.3);
    pole(0,9.34,0,.11,1.7,iron);
    ball(0,10.19,0,.32,'#ecaa43');
    base.dispose();
  }));
  for(let i=0;i<4;i++){
    const a=(i+.5)*tau/4;
    const u=Math.sin(a),v=Math.cos(a);
    at(y,()=>lamp(x+12.34*Math.sin(a+.28),z+12.34*Math.cos(a+.28),400+i));
    at(y,()=>object('Park bench',x+12.49*u,z+12.49*v,a,()=>{
      for(const side of [-1,1]){
        box(side*1.23,.49,.06,.17,1.08,.88,iron);
        box(side*1.23,1.47,.47,.12,1.31,.13,iron);
      }
      for(let j=0;j<3;j++){
        box(0,1.04,j*.32-.32,3.54,.12,.29,green,'woodPaint',1.8);
        box(0,1.43+j*.31,.36,3.54,.26,.12,green,'woodPaint',1.8);
      }
    }));
    at(y,()=>object('Rose border',x+6.92*u,z+6.92*v,a,()=>{
      box(0,.26,0,5.38,.67,1.85,green,'hedge',1.33);
      for(let j=-5;j<=5;j++)for(const side of [-1,1])
        ball(.45*j,.66+.08*Math.sin(j),side*.44,.29,(i+j+side)%3?red:ivory);
    }));
  }
}
