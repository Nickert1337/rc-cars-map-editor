import * as T from '../three.module.min.js';
import {objectHeight} from '../drive/street-props.js';
import {buildFishMarket} from './fish-market.js';

// X, Z, road elevation and half-width. The two visits to (-14, 0) are
// separated by the upper floor of the warehouse.
const route=[
  [24,36,4,5],[24,27,4,5],[26,18,3.8,5],[23,10,3.15,5],[14,5,1.65,4.6],
  [3,1,.48,4],[-7,0,.24,3.7],[-14,0,.22,3.6],[-25,0,.22,3.9],[-36,3,.37,4],
  [-45,1,.5,4],[-51,-7,1,4.35],[-49,-17,1.4,4],[-43,-26,.65,4],[-35,-29,.5,4],
  [-25,-29,.5,4.2],[-21,-36,.6,3.6],[-25,-46,.38,3],[-21,-55,.38,3.1],[-12,-59,.48,3.2],
  [-1,-57,.65,3.4],[5,-49,.95,3.6],[3,-39,.62,3.7],[5,-30,.5,4],[15,-29,.55,4.2],
  [28,-33,1.15,5],[37,-43,2.88,5],[42,-53,4.72,4.5],[53,-56,5.25,4.1],[62,-49,5.12,4.4],
  [60,-38,3.5,4.5],[50,-28,2.29,5],[45,-18,1.8,5.4],[34,-12,2.6,5.8],[17,-10,5.1,5.5],
  [4,-14,6.78,4.7],[-8,-13,7.86,4.4],[-14,-7,8.2,4.1],[-14,1,8.2,4.2],[-14,11,8.2,4.2],
  [-19,18,7.42,4.7],[-31,18,5.43,4.5],[-42,23,4.05,4.7],[-50,24,4,5],[-61,24,4.6,4.7],
  [-68,32,5.6,4.2],[-66,41,3.7,4.5],[-57,51,2.26,4.9],[-49,52,2.26,4.8],[-36,51,2.65,4.65],
  [-25,45,4.52,4.6],[-13,44,5.74,4.9],[-1,52,4.31,4.5],[8,60,3.2,4.3],[19,58,3.17,4.4],[24,49,4,4.9]
];
const gates=new Set([0,5,11,14,24,33,37,40,43,49,53]);
const brick='#a64c32', ivory='#f6e5c4',iron='#233239',red='#bc4434',gold='#ecaa43',wood='#956035';
const green='#145b51',pi=Math.PI,vec=(...a)=>new T.Vector3(...a);
const count=route.length;
function originalRoad(){
  const curve=new T.CatmullRomCurve3(route.map(([x,z,y])=>vec(x,y,z)),true);

  const widthAt=i=>T.MathUtils.lerp(route[Math.floor(i)%count][3],route[(Math.floor(i)+1)%count][3],i%1);
  function road(i,lane=0){
    const t=i/count,p=curve.getPoint(t),d=curve.getTangent(t).setY(0).normalize();
    const yaw=Math.atan2(d.x,d.z);
    p.x+=lane*d.z;p.z-=lane*d.x;
    return {x:p.x,y:p.y,z:p.z,yaw};
  }
  return {road,widthAt,points:route};
}

// A closed uniform cubic B-spline makes curvature continuous through every knot.
// Relax open corners and pin the forks, crossing and starting grid to their decks.
function districtRoad(){
  const target=route.map(p=>p.slice());
  const revised={
    2:[25.7,18,3.8,4.6],3:[22.3,10.5,3.15,4.35],4:[13.6,5.1,1.65,4.05],
    8:[-24,.45,.22,3.6],9:[-35,3.6,.37,3.7],10:[-45,1.1,.64,3.85],
    11:[-51.2,-7,1.14,3.85],12:[-49.4,-17,1.34,3.8],13:[-43.9,-25.1,.75,3.85],
    15:[-26.1,-30.25,.5,3.85],16:[-22.1,-37.4,.6,3.5],17:[-24.2,-45,.38,3.1],18:[-21,-54.4,.38,3.15],
    19:[-11.9,-59.7,.48,3.2],20:[-.8,-57.2,.65,3.4],21:[4.6,-49,.95,3.45],
    22:[3.6,-40,.62,3.7],23:[6.75,-31.1,.5,4],24:[15,-29,.55,4.2],
    26:[36.4,-42,2.77,4.35],27:[43.5,-52.5,4.68,4.1],28:[53,-55.7,5.23,4.2],
    29:[61.8,-49,5,4.4],30:[59.9,-38,3.65,4.5],
    32:[43,-18.6,2.05,4.95],33:[33.1,-11.9,2.86,5],34:[18,-10,5.01,4.9],
    35:[4,-13.6,6.78,4.5],36:[-7.5,-12.6,7.86,4.15],
    39:[-14.4,10.4,8.15,4.15],40:[-20.2,17,7.31,4.55],41:[-31,18.55,5.43,4.6],
    42:[-41.6,22.4,4.11,4.8],44:[-61,25,4.7,4.5],45:[-67.6,32,5.32,4.4],
    46:[-66.5,41.9,3.83,4.5],47:[-58.4,50,2.5,4.75],
    49:[-36.5,51.25,2.7,4.3],50:[-24.2,45,4.52,4.1],51:[-13,44,5.58,4.15],
    52:[-2.5,52,4.31,4.3],53:[8,60,3.19,4.4],54:[18.5,58,3.36,4.5]
  };
  for(const [i,p] of Object.entries(revised))target[i]=p;
  const wrap=i=>(i+count)%count;
  const pinned=new Set([0,1,5,6,7,14,15,23,24,25,31,37,38,43,48,55]);
  const points=target.map((p,i)=>p.map((v,j)=>pinned.has(i)?v:
    v+(target[wrap(i-1)][j]-2*v+target[wrap(i+1)][j])*(j===2?.05:.087)));
  // Solve the cyclic [1,4,1] system for the interpolating control polygon.
  let controls=points;
  for(let n=0;n<24;n++)controls=points.map((p,i)=>p.map((v,j)=>
    (6*v-controls[wrap(i-1)][j]-controls[wrap(i+1)][j])*.25));
  function sample(s,j){
    const i=Math.floor(s),t=s-i,r=1-t;
    const a=controls[wrap(i-1)][j],b=controls[wrap(i)][j],c=controls[wrap(i+1)][j],d=controls[wrap(i+2)][j];
    return (a*r*r*r+b*(4-6*t*t+3*t*t*t)+c*(4-6*r*r+3*r*r*r)+d*t*t*t)/6;
  }
  function road(s,lane=0){
    const yaw=Math.atan2(sample(s+.0001,0)-sample(s-.0001,0),sample(s+.0001,1)-sample(s-.0001,1));
    return {x:sample(s,0)+lane*Math.cos(yaw),z:sample(s,1)-lane*Math.sin(yaw),y:sample(s,2),yaw};
  }
  return {road,widthAt:s=>sample(s,3),points};
}

// Smooth compact profiles in road coordinates. The crest can cross the
// street diagonally, or fade before the other lane to leave a faster line.
function reliefAt(s,lane,edge,turn){
  const u=Math.abs(edge);
  const smooth=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
  const zone=(a,b)=>smooth(a,a+.35,s)*(1-smooth(b-.35,b,s));
  const bell=t=>Math.abs(t)<1?(1-t*t)**3:0;
  const ridge=(at,width,height,skew=0)=>height*bell((s-at-skew*lane)/width);
  const verge=1-smooth(.73,1,u);
  const fixed=zone(0,6.8)+zone(7.5,14.4)+zone(15.65,22.4)+zone(23.8,24.94)+
    zone(25.55,30.5)+zone(31.55,36.98)+zone(39.1,42.85)+zone(43.55,47.55)+zone(48.55,55.95);
  const dirt=zone(43.5,47.6),timber=zone(15.6,22.5);
  const left=bell((lane+1.55)/2.35),right=bell((lane-1.6)/2.5);
  // Drainage crown and uneven setts. Keep both curbs, deck mouths and the
  // two floors of the warehouse at the original design elevation.
  const crown=.032*(1-u*u)-.062*bell((u-.72)/.18);
  const bank=-turn*edge*.29;
  const undulation=.024*Math.sin(13.9*s+lane*.78)+.013*Math.sin(21.3*s-1.43*lane)
      +.027*Math.sin(6.7*s+2.55*lane)+.014*Math.cos(3.35*lane-2.8*s);
  const joints=.038*Math.cos(5*pi*s+.24*lane)+.028*Math.sin(2.4*lane+4*s);
  let y=fixed*(bank+crown+T.MathUtils.lerp(undulation,joints,timber));
  // Settled paving near the starting quay, then the two wharf drains.
  y+=ridge(.78,.32,.132,.066)-ridge(1.3,.28,.085,-.04)*right
    +ridge(2.58,.4,.12,.08)*left-ridge(4.46,.24,.082,.038)
    +ridge(5.58,.23,.093,-.055)-ridge(8.43,.2,.08,.065)
    +ridge(9.43,.39,.18,-.045)*(1-right)+ridge(11.62,.31,.16,.06)*right;
  // Stagger the rises at the east quay so drivers can thread between them.
  y+=ridge(26.55,.47,.22,.03)*(.25+.75*right)-ridge(27.1,.38,.068,.05)
    +ridge(28.24,.44,.17,-.05)*(1-right)+ridge(29.48,.26,.131,.035)
    +ridge(32.4,.4,.126,-.06)*left-ridge(34.56,.31,.097,.04)*right
    +ridge(36.15,.42,.15,.035)+ridge(40.43,.3,.11,-.04);
  // Wheel ruts flank alternating soil ridges, with a shallower outside line.
  y+=dirt*(.056*Math.sin(s*9.1+lane*.7)-.082*(bell((lane-.86)/.52)+bell((lane+.86)/.52)))
    +ridge(44.51,.38,.2,-.045)*(1-.83*right)+ridge(45.46,.4,.21,.026)*(1-.78*left)
    +ridge(46.43,.42,.205,-.041)*(1-.85*right);
  y+=ridge(49.82,.38,.18,.057)*right+ridge(50.76,.36,.15,-.035)
    -ridge(52.13,.37,.11,.06)*left+ridge(54.65,.4,.125,.043);
  return y*verge;
}

// Sample just the road triangles. Use the closest level at the warehouse
// crossing, even when there is a roof or another street above the wharf.
export function roadSurface(model,steps){
  const faces=[],a=vec(),b=vec(),c=vec(),hit=vec(),ray=new T.Ray(vec(),vec(0,-1,0));
  function addStrip(){
    const part=model.parts.at(-1),start=part[4]*3;
    const box=new T.Box3().setFromArray(model.xyz.slice(part[1]*3,(part[1]+13*(steps+1))*3));
    faces.push({start,box,first:part[1]});
  }
  function sampler(xyz=model.xyz){
    const strips=xyz===model.xyz?faces:faces.map(({start,first})=>{
      const box=new T.Box3();
      for(let j=first;j<first+13*(steps+1);j++)box.expandByPoint(hit.fromArray(xyz,j*3));
      return {start,box};
    });
    return function sample(x,z,y){
      const tri=model.triangles;
      let best,distance=1.5;
      ray.origin.set(x,y+distance,z);
      for(const {start,box} of strips){
        if(x<box.min.x||x>box.max.x||z<box.min.z||z>box.max.z)continue;
        for(let j=start;j<start+steps*12*6;j+=3){
          a.fromArray(xyz,tri[j]*3);b.fromArray(xyz,tri[j+1]*3);c.fromArray(xyz,tri[j+2]*3);
          if(!ray.intersectTriangle(a,b,c,false,hit))continue;
          const d=Math.abs(y-hit.y);
          if(d<distance){distance=d;best=hit.y}
        }
      }
      return best;
    }
  }
  function rescale(factor){
    for(const {box} of faces){
      box.min.multiplyScalar(factor);
      box.max.multiplyScalar(factor);
    }
  }
  return {sampler,addStrip,rescale};
}

export function buildCanal(model,kit){
  const {section,object,splitStart,at,shape,box,pole,rod,board,ball,house,treeAt,lamp,boat,
    bicycle,crate,wheel,shopper,windowPane,cap}=kit;
  model.bounds=[[-86,-4,-78],[86,32,78]];
  const {nativePeople:detailed,district,waterfront}=model;
  const {road,widthAt,points}=district?districtRoad():originalRoad();
  const steps=model.relief?24:12;
  const surface=roadSurface(model,steps);
  if(detailed){
    model.ground=surface.sampler();
    model.roadSampler=surface.sampler;
  }
  if(model.relief){model.roadSteps=steps;model.roadOffsets=new Set()}
  const height=(x,y,z)=>model.ground?.(x,z,y)??y;
  let gate=0,waypoint=0;
  points.forEach(([x,z,y],i)=>{
    const main=gates.has(i);
    if(main){gate++;waypoint=0}
    const name=main?'cp_'+gate:'cp_'+gate+'_'+(++waypoint);
    model.route.push(name);model.types[name]=main?'Gate':'Waypoint';
    model.markers[name]=[x,y+.08,z,T.MathUtils.radToDeg(road(i).yaw)];
  });
  model.types.Player='Start';
  model.markers.Player=[24,4.48,38,180];
  model.shortcuts=[
    [[-25,-29],[-12,-29],[-8.6,-29],[6,-29]],
    [[28,-33],[50,-28]],
    [[-50,24],[-50,52]]
  ];
  model.starts=[
    ['Barge jump',[-24,.98,-29,90]],
    ['Timber pier',[28,1.63,-33,T.MathUtils.radToDeg(Math.atan2(22,5))]],
    ['Warehouse',[-14,8.68,-6,0]],
    ['Flower market',district?[-24,7.1,17.4,-85]:[-24,7.15,18,-90]],
    ['Drain pipe',[-50,4.48,24,0]],
    ['Wharf cellars',district?[4,1.08,1.93,-101]:[3,.96,1,-95]]
  ];
  model.practice={label:'Drive section',start:model.starts[0][1]};

  // Each strip is its own editable surface. Independent UVs on the banks
  // keep brick courses horizontal even on steep slopes.
  let chainage=0;
  function grid(rows,material,tint,repeat=3,distances=null){
    const geometry=new T.BufferGeometry(),vertices=[],uv=[],tri=[];
    const width=rows[0].length;
    let v=0;
    rows.forEach((row,i)=>{
      if(i)v+=row[0].distanceTo(rows[i-1][0]);
      let u=0;
      row.forEach((point,j)=>{
        if(j)u+=point.distanceTo(row[j-1]);
        vertices.push(point.x,point.y,point.z);
        if(distances&&material==='wood')uv.push(point.x/2.5,point.z/2.5);
        else if(distances&&width===13)uv.push((j-6)*row[0].distanceTo(row[12])/(12*repeat),distances[i]/repeat);
        else if(distances)uv.push(distances[i]/repeat,point.y/repeat);
        else uv.push(u/repeat,v/repeat);
        const a=i*width+j;
        if(i&&j)tri.push(a-width-1,a-1,a-width,a-width,a-1,a);
      });
    });
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setIndex(tri);geometry.computeVertexNormals();
    shape(geometry,0,0,0,1,1,1,tint,material);
    geometry.dispose();
  }
  function place(name,x,y,z,yaw,build,solid=true){
    at(y,()=>object(name,x,z,yaw,build,solid));
  }
  function trackside(name,i,lane,build,angle=0){
    const {x,y,z,yaw}=road(i,lane);
    place(name,x,y,z,yaw+angle,build);
  }
  const districts=[
    [0,'Canal descent','tarmac'],[4,'Wharf cellars','stone'],[10,'West quay','pavers'],
    [15,'Freight pontoons','timber'],[22,'Harbour bend','pavers'],[26,'Eastern hill','gravel'],
    [32,'Warehouse climb','tarmac'],[37,'Warehouse floor','wood'],[40,'Flower market','pavers'],
    [43,'Excavation','gravel'],[49,'Humpback bridge','stone'],[53,'Finish quay','tarmac']
  ];
  section('Canal basin');
  object('Canal water',0,0,0,()=>box(0,-.78,0,170,.08,154,'white','water',5),false);
  const openEdges=new Set([14,15,22,23,24,25,30,31,42,49]);
  // The lower road runs along X. Each edge of the curved bridge reaches
  // its masonry pier at a different distance along the upper road.
  const pierZ=4.44,pierDepth=1.32,soffit=7.62;
  let area=0;
  for(let i=0;i<count;i++){
    if(i===districts[area+1]?.[0])area++;
    const [start,label,material]=districts[area];
    if(i===start)section(label);
    const elevated=i===37||i===38;
    const pontoon=i>=16&&i<21;
    const dirt=i>=43&&i<49;
    const rows=[];
    for(let n=0;n<=steps;n++){
      const s=i+n/steps,w=widthAt(s),row=[];
      const turn=model.relief?Math.sin(road(s+.36).yaw-road(s-.36).yaw):0;
      for(let j=-6;j<=6;j++){
        const {x,y,z}=road(s,w*j/6);
        const camber=(s>43&&s<47 ? .002+.014*Math.sin(pi*(s-43)/4)**2 : .002)*j*Math.abs(j);
        const rut=dirt ? .044*Math.sin(s*9.5)*Math.sin(j*.73)*Math.sin(pi*(s-43)/6):0;
        const relief=model.relief?reliefAt(s,w*j/6,j/6,turn):0;
        row.push(vec(x,y+camber+rut+relief,z));
      }
      rows.push(row);
    }
    const distances=district?rows.map((row,k)=>{
      if(k)chainage+=row[6].distanceTo(rows[k-1][6]);
      return chainage;
    }):null;
    object(label+' '+(i-start+1),0,0,0,()=>{
      const paved=detailed&&(['tarmac','stone','pavers'].includes(material)||district&&[15,22,23].includes(i));
      const first=model.xyz.length;
      grid(rows,paved?'setts':material,wood,paved&&district?2.45:material==='timber'?2.2:3.8,distances);
      if(district){
        // Dirt and damp along the gutters, worn lighter near the driving line.
        for(let j=first;j<model.xyz.length;j+=3){
          const lateral=Math.abs(((j-first)/3)%13-6)/6;
          const shade=1.09-.48*lateral**4+.05*Math.sin(model.xyz[j]*2.1+model.xyz[j+2]);
          for(let k=0;k<3;k++)model.colors[j+k]*=shade;
        }
      }
      for(const side of [-1,1]){
        const wall=rows.map(row=>{
          const top=row[side<0?0:12],bottom=top.clone();
          // Bury the transition inside the pier, clear of the tunnel.
          const span=elevated&&(!model.abutments||Math.abs(top.z)<pierZ);
          bottom.y=span?soffit:-1.6;
          return side<0?[bottom,top]:[top,bottom];
        });
        grid(wall,pontoon?'steel':'masonry',brick,3,distances);
      }
      if(elevated&&model.abutments){
        const underside=rows.map(row=>[row[12],row[0]].map(p=>vec(p.x,soffit,p.z)));
        grid(underside,'masonry',brick,3);
      }
    });
    if(detailed)surface.addStrip();
    if(model.relief)model.roadOffsets.add(model.parts.at(-1)[4]);
    // Low coping runs along the outside edge, with deliberate gaps at the forks.
    if(!dirt&&!elevated&&!openEdges.has(i)){
      object('Coping '+(i+1),0,0,0,()=>{
        for(const side of [-1,1]){
          const curb=rows.map(row=>{
            const edge=row[side<0?0:12],inner=row[side<0?1:11];
            const a=edge.clone().add(vec(0,.067,0)),b=a.clone().lerp(inner,.36);
            b.y=a.y;
            return side<0?[edge,a,b,b.clone().add(vec(0,-.099,0))]:
              [b.clone().add(vec(0,-.099,0)),b,a,edge];
          });
          grid(curb,pontoon?'timber':'concrete',ivory,1.3);
        }
      });
      if([2,4,8,9,10,11,12,16,18,19,20,26,27,28,29,32,33,34,35,36,39,50,51,52,53,54].includes(i)){
        for(const side of [-1,1]){
          if(i<14&&side<0)continue;
          object('Waterfront railing',0,0,0,()=>{
            let last;
            for(let k=0;k<=4;k++){
              const s=i+k/4,{x,y,z}=road(s,side*(widthAt(s)-.29));
              if(detailed||k>0&&k<4)pole(x,y+.51,z,.044,detailed?1.25:1.04,iron);
              if(last)for(const h of [.46,.99])
                rod([last.x,last.y+h,last.z],[x,y+h,z],.05,iron);
              last={x,y,z};
            }
          });
        }
      }
    }
    if(elevated||dirt||openEdges.has(i))continue;
    for(const side of [-1,1]){
      const {x,z,y,yaw}=road(i,side*(widthAt(i)-.3));
      place(pontoon?'Mooring cleat':'Quay bollard',x,y,z,yaw,()=>{
        pole(0,.39,0,.115,.81,iron);
        pole(0,.68,0,.122,.14,ivory);
        pole(0,.85,0,.16,.085,iron);
      });
    }
  }

  if(model.relief){
    for(const name of model.route){
      const p=model.markers[name];
      p[1]=height(p[0],p[1]-.08,p[2])+.08;
    }
    for(const [label,s] of [['Cobbled drains',4.04],['East quay rollers',26],['Rutted bank',43.8]]){
      const p=road(s);
      model.starts.push([label,[p.x,height(p.x,p.y,p.z)+.48,p.z,T.MathUtils.radToDeg(p.yaw)]]);
    }
  }

  // Keep the usable width clear for an angled landing.
  function deck(name,a,b,width,finish='timber'){
    const [x,z,y]=a,dx=b[0]-x,dz=b[1]-z,dy=b[2]-y;
    const span=Math.hypot(dx,dz),len=Math.hypot(span,dy),tilt=-Math.atan2(dy,span);
    place(name,x+dx/2,(y+b[2])/2,z+dz/2,Math.atan2(dx,dz),()=>{
      box(0,-.086,0,width,.17,len+.075,wood,finish,1.7,tilt);
      for(const side of [-1,1])box(side*(width/2-.07),.002,0,.13,.024,len,red,'redPaint',1,tilt);
    });
  }
  // Cut each end of a gangway against the actual bank, including its
  // camber. A narrow iron sill covers the expansion joint at the quay.
  function gangway(name,x,z,slope,half,left,right,crown){
    const row=[],far=[],across=16;
    for(let i=0;i<=across;i++){
      const lane=half*(1-i*2/across);
      const point=(t,y)=>vec(x+t-slope*lane,y,z+t*slope+lane);
      function end(spec){
        if(spec.level!==undefined)return point(spec.t,spec.level);
        let {street,water}=spec;
        for(let j=0;j<13;j++){
          const mid=(street+water)/2,p=point(mid,0);
          if(model.ground(p.x,p.z,spec.y)===undefined)water=mid;
          else street=mid;
        }
        const p=point(street+Math.sign(street-water)*.028,0);
        p.y=model.ground(p.x,p.z,spec.y)+.007;
        return p;
      }
      row.push(end(left));far.push(end(right));
    }
    const surface=t=>row.map((v,i)=>{
      const p=v.clone().lerp(far[i],t);
      p.y+=crown*4*t*(1-t);
      return p;
    });
    const drop=(p,d)=>p.clone().add(vec(0,-d,0));
    object(name,0,0,0,()=>{
      const rows=Array.from({length:13},(_,i)=>surface(i/12));
      grid(rows,'timber',wood,1.9);
      for(const i of [0,across]){
        grid(rows.map(r=>[r[i],drop(r[i],.24)]),'timber',wood,2);
        grid(rows.map(r=>[drop(r[i],.025),drop(r[i],.115)]).map(pair=>{
          for(const p of pair)p.z+=i?-.006:.006;
          return pair;
        }),'redPaint',red,2);
      }
      grid(rows.map(r=>[drop(r[across],.24),drop(r[0],.24)]),'timber',wood,2);
      for(const [i,t] of [[0,.025],[1,.975]]){
        const edge=i?far:row;
        grid([edge,edge.map(p=>drop(p,.24))],'steel',iron);
        grid([edge,surface(t)].map(r=>r.map(p=>drop(p,-.009))),'steel',iron,1.4);
      }
    });
    return surface;
  }
  section('Barge shortcut');
  if(waterfront){
    gangway('Run-up',-25,-29,0,1.85,{street:0,water:5,y:.5},{t:8.5,level:.5},.028);
    for(const side of [-1,1])place('Landing stage',-18.7,.5,-29+side*1.52,0,()=>{
      box(0,-.32,0,4.6,.24,.25,wood,'timber',1.8);
      for(const x of [-1.46,1.46])pole(x,-1,0,.14,1.45,wood);
      rod([-1.46,-1.03,0],[1.46,-.28,0],.083,wood);
    });
  }else deck('Run-up',district?[-23.8,-29,.53]:[-28,-29,.5],[-16.5,-29,.5],3.7);
  deck('Launch pallet',[-16.5,-29,.5],[-12,-29,1.92],3.15);
  deck('Landing on cargo',[-8.6,-29,1.21],[-4,-29,.5],3.7);
  if(waterfront){
    deck('Barge deck',[-4,-29,.5],[.76,-29,.5],3.85);
    place('Landing ramp cradle',-8.6,.36,-29,0,()=>{
      for(let j=0;j<5;j++){
        const x=.14+j*.96,h=.69-.71*x/4.6;
        box(x,h/2,0,.24,h,3.54,wood,'timber',1.8);
      }
      for(const s of [-1,1]){
        rod([0,.6,s*1.6],[3.83,.015,s*1.6],.085,wood);
        box(.17,.28,s*1.77,.16,.51,.084,iron);
      }
    });
    gangway('Hinged linkspan',0,-29,0,1.76,{t:.76,level:.5},{street:6,water:1.55,y:.5},.045);
  }else deck('Barge deck',[-4,-29,.5],[9,-29,.5],3.85);
  place('Freight barge',-4,.44,-29,0,()=>{
    box(0,-.8,0,10.3,1.42,5.1,iron);
    box(0,-.18,0,10.38,.22,5.17,red);
    for(const side of [-1,1])for(let i=-4;i<=4;i+=2)
      shape(wheel,i,-.43,side*2.62,.39,.39,.39,iron);
    if(waterfront){
      box(3,.78,-1.98,3.4,1.8,1.14,green,'woodPaint',1.7);
      box(3,.13,-1.98,3.5,.19,1.2,ivory);
      for(const s of [-1,1]){
        box(3+s*1.71,1,-1.98,.088,.85,.86,'white','window');
        pole(3+s*1.62,.94,-1.41,.054,1.68,ivory);
      }
      pole(4.29,2.19,-1.96,.102,.71,iron);
      pole(4.29,2.55,-1.96,.147,.081,iron);
    }else box(3,.78,-1.98,3.4,1.8,1.14,green);
    windowPane(3,1,-1.38,2.8,.85,false);
    box(3,1.77,-1.98,3.65,.19,1.4,ivory);
  });
  place('Rowboat below jump',-10.31,-.5,-29,0,()=>{
    box(0,0,0,1.65,.55,5.32,green);
    for(const s of [-1,1])box(s*.82,.36,0,.12,.43,5.3,wood);
    for(const i of [-2,0,2])box(0,.42,i,1.63,.12,.4,wood);
  });
  section('Eastern shortcut');
  if(waterfront){
    const pier=gangway('Timber pier',28,-33,5/22,1.04,{street:4,water:8,y:1.5},
      {street:19,water:14,y:2.1},.14);
    for(const t of [.12,.37,.63,.88]){
      const row=pier(t),mid=row[8];
      place('Trestle',mid.x,mid.y,mid.z,Math.atan2(22,5),()=>{
        box(0,-.33,0,2.77,.22,.21,wood);
        for(const side of [-1,1])rod([side*1.21,-1.31,0],[0,-.36,0],.078,wood);
      });
      for(const j of [0,16]){
        const v=row[j].clone().sub(mid).normalize().multiplyScalar(1.24).add(mid);
        place('Jetty piling',v.x,v.y,v.z,0,()=>{
          pole(0,-1.54,0,.127,4.22,wood);pole(0,.52,0,.135,.17,ivory);
        });
      }
    }
  }else{
    deck('Timber pier',district?[31.45,-32.216,1.33]:[28,-33,1.15],[50,-28,2.29],2.08);
    for(let i=1;i<=4;i++)for(const side of [-1,1]){
      place('Jetty piling',28+4.4*i,0,-33+i+side*1.16,0,()=>{
        pole(0,.5,0,.13,4,wood);pole(0,2.47,0,.135,.21,ivory);
        if(detailed&&side===1)box(0,.92+1.14*i/5,-1.16,.22,.21,2.57,wood);
      });
    }
  }
  section('Drain shortcut');
  deck('Cut into bank',district?[-50,28,4.07]:[-50,24,4],[-50,29.3,4],3.7,'gravel');
  deck('Trench bed',[-50,29.3,4],[-50,46.6,2.32],3.7,'gravel');
  deck('Return to quay',[-50,46.6,2.32],[-50,49.2,2.3],3.7,'gravel');
  // A hollow concrete barrel with an open bore and a flat driving strip.
  object('Concrete drain pipe',0,0,0,()=>{
    const rows=[];
    for(let k=0;k<=9;k++){
      const z=31+k*1.55,y=4-(z-29.3)*1.68/17.3;
      const ring=[];
      for(let j=0;j<=20;j++){
        const angle=2*pi*j/20;
        ring.push(vec(-50+1.6*Math.sin(angle),y+1.59-1.6*Math.cos(angle),z));
      }
      rows.push(ring);
    }
    grid(rows,'concrete',ivory,2.9);
    const outer=rows.map(r=>r.map((v,i)=>v.clone().add(vec(.2*Math.sin(i*pi/10),-.2*Math.cos(i*pi/10),0))));
    grid(outer.map(r=>r.slice().reverse()),'concrete',ivory);
    grid([outer[0],rows[0]],'stone',ivory);
    grid([rows.at(-1),outer.at(-1)],'stone',ivory);
  });

  // Street furniture follows the bank, independent of the racing markers.
  function cargo(x,z,y,size=1){
    box(x,y+size*.5,z,size,size,size,wood,'wood',1.8);
    for(const s of [-1,1]){
      box(x+s*.44*size,y+size*.5,z,size*.1,size*1.04,size*1.04,'#674530');
      box(x,y+size*(.5+s*.44),z,size*1.04,size*.1,size*1.045,'#674530');
    }
    rod([x-size*.42,y+.1*size,z-size*.53],[x+size*.42,y+.92*size,z-size*.53],.052,wood);
  }
  function boards(name,x,y,z,yaw,text,fast=false){
    place(name,x,y,z,yaw,()=>{
      pole(0,.68,0,.065,1.4,iron);
      board(text,0,1.37,0,district?1.52:2.1,district?.46:.64,fast?'#be482b':'#195649');
      box(0,district?1.09:.93,0,district?1.55:2.14,.085,.12,fast?gold:ivory);
    });
  }
  section('Quay start');
  place('Start arch',24,4,36,pi,()=>{
    for(const s of [-1,1]){
      box(s*3.98,2,0,.24,4,.35,green);
      for(let j=0;j<4;j++)box(s*3.98,.25+j*.52,0,.26,.23,.37,ivory);
    }
    board('KADE',0,3.8,0,8.48,1.1,'#18483c');
    splitStart(false);
    for(let i=0;i<32;i++)for(let j=0;j<2;j++)
      box((i-15.5)*.24,.027,j*.24,.24,.02,.24,(i+j)%2?ivory:iron);
  });
  if(!kit.fishMarket)place('Chicane barrier',model.cityScale<1?23.1:23.65,3.87,20,.17,()=>{
    box(0,.47,0,2.16,.5,.18,red);
    for(const s of [-1,1]){
      box(.81*s,.42,0,.14,.88,.36,wood);
      box(.47*s,.47,0,.37,.49,.21,ivory);
    }
  });
  section('Wharf arches');
  // The vault carries the upper road. Its walls stop short of the lower lane.
  place('Brick underpass',-14,0,0,0,()=>{
    for(const side of [-1,1]){
      box(0,3.5,side*pierZ,10,8.9,pierDepth,brick,'brick',2.2);
      box(0,1,side*3.79,10,.22,.21,ivory);
      for(let k=0;k<8;k++){
        const a=(k+.5)*pi/16;
        box(0,2.7+3.99*Math.sin(a),side*3.99*Math.cos(a),10.32,.93,.84,brick,'brick',2,side*a);
      }
    }
    box(0,7.26,0,10,1.24,9.3,brick,'masonry',2.5);
    for(const x of [-3,0,3]){
      if(detailed)pole(x,6.17,0,.04,1.04,iron);
      pole(x,5.64,0,.37,.19,gold,cap,'glow');
    }
  });
  for(let i=0;i<6;i++){
    const x=i<3?-6.65+i*4.6:-21.44-(i-3)*4.6;
    place('Wharf cellar '+(i+1),x,0,-4.55,0,()=>{
      box(0,1.37,-2.36,4.59,5.74,4.82,brick,'brick',2.1);
      box(0,4.21,-1.89,4.59,.18,4,ivory);
      box(0,1.52,.14,2.65,2.71,.21,green,'woodPaint',1.6);
      for(const side of [-1,1]){
        box(side*1.43,1.13,.14,.23,2.4,.28,ivory);
        for(let j=0;j<5;j++){
          const a=(j+.5)*pi/10;
          rod([side*1.45*Math.cos(a-pi/20),2.24+1.33*Math.sin(a-pi/20),.25],
              [side*1.45*Math.cos(a+pi/20),2.24+1.33*Math.sin(a+pi/20),.25],.14,ivory);
        }
        box(.62*side,1.37,.28,1.2,.12,.08,iron);
      }
    });
  }
  place('Overturned delivery',-5,.28,-1.92,.1,()=>{
    cargo(0,0,0,.88);
    for(let j=0;j<8;j++)ball(-.64-j*.28,.14,.52+.37*Math.sin(j),.13,'#ed8729');
  });
  at(.25,()=>bicycle(-20,1.92,1));
  section('Clock warehouse');
  place('Warehouse shell',-14,8.2,1.4,0,()=>{
    for(const s of [-1,1]){
      box(4.32*s,2.7,0,.42,5.7,15.2,brick,'brick',2.5);
      box(3.92*s,4.82,0,.36,.33,15.3,wood);
      for(let j=-2;j<=2;j++){
        box(4*s,2.67,j*3,.11,2.89,2.26,ivory,'lit');
        box(3.88*s,2.4,j*3-1.42,.19,5.1,.24,wood);
      }
      box(0,5.39,s*7.52,8.8,2,.29,brick,'brick',2);
      for(let j=0;j<4;j++)box(0,6.6+j*.42,s*7.52,7.67-1.79*j,.43,.27,brick,'brick',2.4);
      for(let k=0;k<2;k++)box((k?1:-1)*3.54,2.24,s*7.62,1.55,4.54,.41,green,'woodPaint',2);
      for(let k=0;k<9;k++)box(s*(k+.5)*.52,8.31-k*.28,0,.54,.32,16,red,'tiles',1.8);
    }
    box(0,6.29,-7.72,2.12,2.12,.12,ivory,'clock');
    for(const j of [-6,-2,2,6]){
      box(0,5,j,8.2,.28,.31,wood);
      if(detailed)pole(0,4.85,j,.085,.22,iron);
      pole(0,4.71,j,.35,.21,gold,cap,'glow');
    }
  });
  if(detailed)place('Loft trusses',-14,8.2,1.4,0,()=>{
    for(const z of [-6,-2,2,6]){
      for(const s of [-1,1]){
        rod([0,8.16,z],[s*4.38,5.7,z],.17,wood);
        rod([0,5,z],[s*2.9,6.48,z],.13,wood);
        rod([s*4,3.17,z],[s*2.3,5,z],.11,wood);
      }
      pole(0,6.5,z,.15,3.1,wood);
    }
    box(0,8,0,.27,.25,15.2,wood);
    for(const s of [-1,1])for(let i=-2;i<=2;i++){
      for(let j=-1;j<=1;j++){
        box(3.91*s,2.67+j*.73,3*i,.1,.062,2.26,iron);
        box(3.91*s,2.67,3*i+j*.56,.1,2.89,.062,iron);
      }
    }
  });
  for(const s of [-1,1]){
    place('Loading balcony',-14+4.62*s,8.2,1.4,s*pi/2,()=>{
      for(let j=-2;j<=2;j++){
        windowPane(j*2.85,2.77,.035,1.9,2.47,false);
        for(const side of [-1,1])box(j*2.85+1.12*side,2.74,.06,.37,2.51,.18,green);
        box(j*2.85,4.14,.11,2.76,.23,.32,ivory);
      }
      box(0,-.17,.41,14.95,.33,1.28,wood,'timber',2);
      for(let j=-6;j<=6;j++)pole(j*1.14,.49,1,.047,1.07,iron);
      for(const h of [.46,1])box(0,h,1,13.7,.065,.063,iron);
      box(0,5.01,.92,.21,.23,2.85,iron);
      rod([0,5,2.15],[0,2.34,2.15],.033,iron);
      cargo(0,2.16,1.04,1.31);
    });
  }
  place('Forklift and raised pallet',-11.12,8.22,2,0,()=>{
    box(0,.72,0,1.87,1.23,1.42,'#e7a535');
    for(const x of [-.61,.62])for(const s of [-1,1]){
      rod([x,.43,s*.61],[x,.43,s*.88],.432,iron);
      rod([x,.43,s*.87],[x,.43,s*.91],.22,gold);
    }
    box(-.98,1.45,0,.19,2.92,1.43,iron);
    for(const z of [-.46,.46]){
      box(-1.9,1.03,z,1.99,.11,.14,iron);
      box(.76,1.78,z,.09,1.61,.09,iron);
    }
    box(.11,2.6,0,1.85,.13,1.54,gold);
    box(-1.94,1.21,0,1.78,.19,1.54,wood);
    cargo(-1.94,0,1.31,1.28);
  });
  place('Coffee shipment',-16.2,8.2,.8,.09,()=>{
    for(const s of [-1,1])cargo(0,s*.81,0,1.51);
    cargo(.1,0,1.51,1.31);
    for(let j=0;j<4;j++)ball(.71,.34,1+j*.68,.48,'#bb9462',.78,'timber');
  });
  section('Tulip market');
  function stall(i,side,shade){
    const base=road(i,side*2.48),near=road(i-.12,side*2.48),far=road(i+.12,side*2.48);
    const slope=(far.y-near.y)/Math.hypot(far.x-near.x,far.z-near.z);
    const first=model.xyz.length;
    trackside('Tulip stall',i,side*2.48,()=>{
      for(const u of [-1,1])for(const v of [-1,1])
        box(u*1.13,1.15,v*1.51,.1,2.45,.1,wood);
      box(0,1.04,0,2.62,.16,3.44,wood,'timber',2);
      for(let j=-5;j<=5;j++){
        const tint=j%2?shade:ivory;
        for(const v of [-1,1])box(j*.27,2.54,v*.96,.277,.08,2.04,tint,'plain',0,v*.28);
        box(j*.27,2.07,-1.93,.273,.4,.06,tint);
      }
      if(!district)board('TULPEN',0,2.11,-2.015,2.42,.48,green);
      else{
        for(const s of [-1,1]){
          box(s*1.14,.91,0,.15,.15,3.54,wood);
          for(const direction of [-1,1]){
            rod([s*1.14,.29,direction*1.51],[s*1.14,1,direction*.93],.056,wood);
            box(s*1.14,1.13,direction*1.51,.19,.09,.19,iron);
          }
        }
        for(let j=-5;j<=5;j++)ball(j*.27,1.9,-1.93,.137,j%2?shade:ivory,.86);
      }
      for(const u of [-1,1])for(let j=-1;j<=1;j++){
        pole(u*.73,1.32,j,.33,.41,iron,cap);
        for(let k=0;k<(district?13:8);k++){
          const x=u*.73+.22*Math.sin(k*2.4),z=j+.22*Math.cos(k*2.4);
          rod([u*.73,1.43,j],[x,1.82,z],.027,green);
          if(district){
            ball(x,1.72+(k%2)*.08,z,.095,'#3b8033',1.8);
            ball(x,1.89+.10*Math.sin(k*7.7),z,.094,['#ef332a','#ffca28','#eb468b'][j+1],1.59);
          }else ball(x,1.85+(k%3)*.07,z,.123,[red,gold,'#df6581'][j+1],1.29);
        }
      }
    });
    // Keep the passage under the counter clear even on a steep descent.
    for(let v=first;v<model.xyz.length;v+=3){
      const offset=(model.xyz[v]-base.x)*Math.sin(base.yaw)+(model.xyz[v+2]-base.z)*Math.cos(base.yaw);
      // Leave space for the unscaled buggy and antenna under the counter.
      if(model.cityScale<1)model.xyz[v+1]=base.y+(model.xyz[v+1]-base.y)*1.32;
      model.xyz[v+1]+=slope*offset;
    }
  }
  stall(40.9,1,red);stall(41.55,-1,green);stall(42.4,1,'#356da1');
  for(const i of [41.21,42.01]){
    const p=road(i,-2.15),dx=Math.cos(p.yaw)*4.3,dz=-Math.sin(p.yaw)*4.3;
    at(height(p.x,p.y,p.z),()=>shopper(p.x,p.z,dx,dz,i<42?green:red));
  }
  section('Roadworks');
  if(detailed)place('Excavator mound',-61.66,5.21,district?31.05:29.3,0,()=>{
    box(0,-3.3,0,4.9,6.6,4.46,wood,'gravel',3.3);
  });
  place('Excavator',-62,detailed?5.21:4.74,district?30.45:28.7,pi*.4,()=>{
    for(const s of [-1,1]){
      box(s*.9,.4,0,.6,.81,3.52,iron);
      for(let j=-2;j<=2;j++)box(s*.9,.79,j*.64,.65,.1,.22,wood);
    }
    box(0,1.3,0,2.57,.96,2.84,gold);
    box(-.4,2.48,-.4,1.32,1.52,1.72,'#234859');
    box(-.4,3.3,-.4,1.5,.18,1.96,gold);
    rod([.72,1.58,.65],[.72,4.42,3],.29,gold);
    rod([.72,4.42,3],[.72,1.16,4.6],.23,gold);
    box(.72,1.01,4.61,.98,.89,1.1,iron);
  });
  for(let j=0;j<12;j++){
    const i=44+j*.28;
    trackside('Loose bricks',i,(j%2?1:-1)*(1.96+(j%3)*.37),()=>{
      for(let k=0;k<3;k++)box(k*.18,.12,k*.35,.49,.26,.26,brick);
    },j*.43);
  }

  // Blocks fill the islands between the lanes and support the terraces.
  section('Quays and courtyards');
  function block(name,x,z,w,d,y,finish='stone'){
    place(name,x,y,z,0,()=>{
      box(0,-(y+1.6)/2,0,w,y+1.4,d,brick,'masonry',2.4);
      box(0,-.078,0,w+.12,.15,d+.12,ivory,finish,3.5);
    });
  }
  block('East bank',43,29,waterfront?25:28,64,3.72);
  block('Start terrace',10,29,18,26,3.91);
  block('West island',-32,-13.6,17,14,1.85);
  block('Wharf roof garden',-4,-6,9,4,4);
  block('Flower square',-29,waterfront?31.5:29,waterfront?26:24,waterfront?9:10.6,3.87);
  block('Outer quay',-66,-9,19,53,2.1);
  block('Freight yard',-8,-69,76,8,2.07);
  block('Canal gardens',-19,waterfront?69.6:67,80,waterfront?7:6,3.52);
  block('Depot',waterfront?72:69,-19,8,67,3.84);
  block('Bridgehead',-26,-40,1.8,4,1.05);
  if(waterfront)block('Harbour island',-10.7,-43.1,13.7,14,.91);
  else block('Harbour island',-11,-44,11,14,.91);
  block('Customs yard',21,waterfront?-50.6:-49,14,21,2.14);
  block('South jetty',waterfront?-55:-67,waterfront?62:60,waterfront?35:32,8,2.28);
  block('Builders yard',-60.6,36,9.5,10,3.34,'gravel');
  block('Pier workshop',37,-22,5,6,1.7);
  section('Gabled streets');
  let number=0;
  function terrace(x,z,y,yaw,n){
    const first=number;
    for(let i=0;i<n;i++){
      const index=number++,u=i*6.46;
      place('Canal house '+(index+1),x+Math.cos(yaw)*u,y,z-Math.sin(yaw)*u,yaw,()=>{
        box(0,-(y+1.5)/2,-3,6.45,y+1.5,6,brick,'masonry',3);
        house(waterfront?index:(index*5+3)%23);
      });
    }
    if(!waterfront)return;
    for(const side of [-1,1]){
      const u=side<0?-3.22:(n-1)*6.46+3.22;
      const a=x+Math.cos(yaw)*u-3*Math.sin(yaw);
      const b=z-Math.sin(yaw)*u-3*Math.cos(yaw);
      place('Corner return '+(first+1),a,y,b,yaw+side*pi/2,()=>{
        for(const v of [1.73,4.8,7.76])for(const w of [-1.46,1.46]){
          windowPane(w,v,.055,1.09,1.85,false);
          box(w,v+1,.085,1.28,.13,.18,ivory);
        }
        box(0,.29,.02,6,.58,.13,ivory,'masonry',2.4);
        box(0,3.15,.035,6,.21,.21,ivory);
        box(side*2.7,4.53,.1,.11,9.06,.12,iron);
      });
    }
  }
  terrace(32,3,3.72,-pi/2,9);
  terrace(15,38,3.91,pi/2,4);
  terrace(-58,9,2.1,pi/2,6);
  terrace(-35,-65,2.07,0,9);
  terrace(20,waterfront?67.5:65,3.52,pi,9);
  terrace(-19.8,waterfront?29.65:26,3.87,pi,4);
  terrace(waterfront?-33:-36,waterfront?-10:-7.4,1.85,pi,2);
  terrace(waterfront?69.6:66,-48,3.84,-pi/2,waterfront?9:6);
  terrace(-41,waterfront?60:58,2.28,pi,5);
  terrace(-13.9,waterfront?-43:-38,.91,0,2);
  terrace(waterfront?24:27,-53,2.14,-pi/2,2);
  section('Boats and trees');
  const moorings=waterfront?[[10.4,11.86,pi/2],[4,10.5],[-29,10.1],[10,-41],[16,-20.4],
    [-19,40.5],[-4,39.7],[61,12],[57,-11],[29,66]]:[[15,10.7],[10,10],[4,9],[-6,8],[-29,11],[-40,-12],[10,-41],
    [16,-19],[4,-23],[-20,36],[2,43],[45,3],[57,-11],[32,56]];
  for(const [x,z,yaw] of moorings){
    if(detailed&&((x===-6&&z===8)||(x===-40&&z===-12)||(x===4&&z===-23)))continue;
    at(detailed?.39:.58,()=>boat(x,z,number++,yaw));
  }
  const trees=waterfront?[[18,33,3.91],[7,17,3.91],[5,39,3.91],
    [-24,27.47,3.87],[-32,27.47,3.87],[-2,-5,4],
    [50,3,3.72],[18,-41,2.14]]:[[30,24,3.72],[30,11,3.72],[18,33,3.91],[7,17,3.91],[5,39,3.91],
    [-24,25,3.87],[-32,24,3.87],[-38,-10,1.85],[-2,-5,4],[-57,1,2.1],[-56.8,-19,2.1],
    [50,3,3.72],[-9,-39,.91],[18,-40,2.14],[-22,64,3.52],[13,64,3.52]];
  for(const [x,z,y] of trees){
    at(y,()=>treeAt(x,z,number++));
  }
  for(const i of [0.55,1.8,3,4,6,8.5,10,12,14,22,26,29,31.8,34,35,40,41.8,50,52,55]){
    const p=road(i,widthAt(i)-.73);
    at(p.y,()=>lamp(p.x,p.z,number++));
  }
  for(const i of [1.46,4.2,9.2,12.7,17,19,21,24.5,26.3,29,32.8,35,40.5,48.5,51.4,54.46]){
    if(kit.fishMarket&&i===1.46){number++;continue}
    const p=road(i,-2.62);
    at(p.y,()=>crate(p.x,p.z,number++));
  }
  section('Quay repairs');
  if(district){
    for(const s of [-1,1]){
      place('Spoil bank',-50+s*2.85,3.8,31,0,()=>{
        for(let i=0;i<6;i++)ball(s*(i%2)*.36,-.49-.15*i,1.4*i,1.26,'#d2aa78',.98,'gravel');
      });
    }
  }
  for(const x of [-53.4,-46.6]){
    place('Trench wall',x,0,38,0,()=>{
      box(0,.55,0,2.1,3.8,16,brick,'brick',2.4);
      box(0,2.31,0,2.4,.51,16,wood,'gravel',2.5);
      for(let j=0;j<5;j++)box(0,2.85,-7+j*3,2.13,.53,2.47,wood,'gravel',2.7,.095*(j-2));
    });
  }
  if(detailed){
    for(const x of [-53.1,-46.9])place('Trench shoulder',x,0,38,0,()=>{
      box(0,.61,0,2.38,4,17.92,brick,'masonry',2);
      box(0,3.04,0,2.42,.97,17.65,wood,'gravel',2.4,.095);
    });
  }
  for(const [x,z] of [[-53,30],[-47,30],[-53,46],[-47,46]]){
    place('Striped trestle',x,detailed?3.525-(z-38)*Math.tan(.095):z===30?3.64:2.08,z,.12,()=>{
      for(const s of [-1,1])for(const u of [-1,1])box(s*.66,.53,.2*u,.099,1.18,.098,wood,'timber',2,.4*u);
      for(let j=-3;j<=3;j++)box(j*.27,.86,0,.27,.39,.16,j%2?red:ivory);
    });
  }
  section('Dockside crane');
  if(waterfront){
    place('Dockside walk',-10,.45,-25.99,0,()=>{
      box(0,.026,0,18,.065,.51,ivory,'stone',1.1);
      for(const u of [-8.7,-4.2,0,4.2,8.7]){
        pole(u,.34,0,.112,.65,iron);pole(u,.63,0,.155,.1,iron);
        box(u,-.45,-.33,.25,1.6,.18,wood,'timber',1.7);
      }
    });
    place('Pier freight',37,1.7,-22,.07,()=>{
      cargo(0,0,0,1.32);cargo(-1.27,0,0,1.07);cargo(.16,-1.43,0,1.27);
      cargo(.05,-.21,1.32,.85);
      for(const side of [-1,1]){
        pole(1.86*side,.36,-2.61,.12,.74,iron);
        box(1.86*side,-.96,-3.06,.24,2.75,.21,wood);
      }
    });
    place('Loading quay',-9,.91,-38.1,0,()=>{
      for(const s of [-1,1]){
        for(let i=0;i<4;i++)box(s*(2.08+i*.39),.035,1.86,.39,.07,.29,i%2?iron:gold);
        pole(s*2.7,.31,1.26,.14,.62,iron);
        pole(s*2.7,.62,1.26,.195,.09,iron);
      }
      box(0,.1,0,4.52,.23,3.54,ivory,'concrete',1.7);
      cargo(-5.41,.4,0,1.36);cargo(-4.04,.47,0,1.18);cargo(-4.99,.53,1.36,.91);
    });
  }
  place('Harbour crane',-9,.91,-38.1,0,()=>{
    box(0,.42,0,3.8,.85,3,iron);pole(0,2.6,0,.91,4.42,gold);
    if(waterfront){
      for(const y of [.91,1.11,3.86])pole(0,y,0,1.01,.11,iron);
      for(let j=0;j<8;j++)box((j-3.5)*.414,.54,1.524,.413,.29,.07,j%2?iron:gold);
    }
    box(0,5,0,2.84,2.3,2.75,gold);
    windowPane(0,5.39,1.4,2.42,1.1,false);
    for(const s of [-1,1]){
      rod([s,4,1],[s*.38,10,9],.21,gold);
      rod([s,6.1,-.7],[s*.38,10,9],.115,iron);
    }
    if(waterfront){
      for(const s of [-1,1]){
        rod([s*.94,5.08,-1.05],[s*.73,8.29,-.62],.106,iron);
        rod([s*.73,8.29,-.62],[s*.38,10,9],.05,iron);
      }
      rod([-.91,8.29,-.62],[.91,8.29,-.62],.125,gold);
      box(0,6.21,0,3.12,.18,2.96,iron);
      for(const s of [-1,1]){
        box(s*1.424,5.39,0,.07,1.1,2.28,'white','window');
        for(let j=-1;j<=1;j++)box(s*1.469,5.39,j*.71,.055,1.16,.06,gold);
      }
      const node=(s,t)=>[s*(1-.62*t),4+6*t,1+8*t];
      for(let j=0;j<7;j++){
        const side=j%2?1:-1;
        rod(node(side,j/7),node(-side,(j+1)/7),.074,gold);
        rod(node(side,j/7),node(-side,j/7),.058,iron);
      }
      rod([-.4,10,9],[.4,10,9],.27,gold);
      rod([-.25,7.44,9],[.25,7.44,9],.26,gold);
      for(const s of [-1,1])rod([s*.22,10,9],[s*.22,7.43,9],.035,iron);
    }
    if(detailed){
      rod([-.51,10,9],[.51,10,9],.15,iron);
      for(const side of [-1,1])rod([0,7.36,9],[side*.79,6.46,9],.046,iron);
    }
    if(!waterfront)rod([0,10,9],[0,6.44,9],.06,iron);
    cargo(0,9,4.77,1.72);
  });
  section('Canal frontage');
  // Rear windows on the terraces that face back onto the water.
  for(const [x,z,height,angle,n] of [[-19.8,waterfront?35.75:32.1,3.87,0,4],[waterfront?-33:-36,waterfront?-3.9:-1.3,1.85,0,2],
    [8.9,38,3.91,-pi/2,4]]){
    for(let i=0;i<n;i++){
      place('Rear gallery',x-(angle?0:i*6.46),height,z-(angle?i*6.46:0),angle,()=>{
        for(const y of [2.4,5.25,8.05])for(const u of [-1.52,1.52])
          windowPane(u,y,.02,1.59,1.82,false);
        box(0,.17,.1,6.42,.34,.47,ivory);
      });
    }
  }
  if(detailed){
    section('Market waterfront');
    // Keep scenery beyond the road edge, leaving both routes open.
    block('Market backstreet',-39,11,14,5,4.11,'setts');
    terrace(waterfront?-43:-42,waterfront?13.04:12,4.11,0,2);
    block('West embankment',-78,35,10,39,4.05);
    terrace(-74,50,4.05,pi/2,5);
    block('North quay',-56,-41,18,8,1.34);
    terrace(-63,-37,1.34,0,3);
    block('Dockside',-10,waterfront?-21.65:-21,18,waterfront?9.25:6,.45);
    terrace(-6,-24,.45,pi,2);
    block('Canal walk',-7,9,13,3.8,.65,'setts');
    for(const [x,z,y] of [[-45,29.3,4.21],[-34,13,4.11],[-42,13,4.11],model.abutments?[-2.25,8.3,.65]:[-4,8,.65],
        model.abutments?[-6.75,8.35,.65]:[-11,8,.65],[-2,-23,.45],[-18,-23,.45],[-75,31,4.05],[-57,-38,1.34]]){
      if(waterfront&&[-34,-42,-75,-57,-18].includes(x))continue;
      if(x===-45)block('Elm terrace',x,z,2.1,2.2,y);
      at(y,()=>treeAt(x,z,number++));
    }
    for(const [i,lane] of [[5.2,3],[8.6,-2.81],[14.5,3],[41.4,3.82],[42.6,-3.55]]){
      const p=road(i,lane);
      at(height(p.x,p.y,p.z),()=>bicycle(p.x,p.z,number++));
    }
    section('Cellar gardens');
    for(const x of [-30.64,-26.04,-21.44,-6.65,-2.05,2.55]){
      place('Flower boxes and shutters',x,4.3,-4.55,0,()=>{
        for(const u of [-2,0,2])pole(u,.48,0,.045,1,iron);
        for(const y of [.44,.94])box(0,y,0,4.6,.062,.07,iron);
        box(.05,.4,.14,2.38,.33,.41,'#8e422c','brick',1.8);
        for(let j=0;j<12;j++){
          const u=j*.19-1;
          ball(u,.6,.18,.23,'#497330',1.28);
          ball(u,.69+.1*Math.sin(j),.36,.137,[red,gold,'#e56b89'][j%3]);
        }
        for(const side of [-1,1]){
          box(side*.69,-2.7,.34,1.33,2.2,.09,green,'woodPaint',1.7);
          for(let j=-1;j<=1;j++)box(side*.69,-2.7+j*.85,.4,1.31,.1,.09,iron);
          rod([side*.13,-3.47,.4],[side*1.25,-2.87,.4],.058,iron);
        }
      });
    }
    section('Freight wharf');
    for(const side of [-1,1]){
      place('Launch supports',-14.21,.5,-29+side*1.37,0,()=>{
        for(let k=-2;k<=2;k++)pole(k,-.76+k*.15,0,.16,2.58+.33*k,wood);
        rod([-2.2,-.26,0],[2.12,1.11,0],.118,wood);
      });
      place('Barge moorings',-4,.44,-29+side*2.39,0,()=>{
        for(const u of [-4,0,4])pole(u,.25,0,.09,.65,iron);
        for(const u of [-2,2])for(const v of [-1,1])
          rod([u,.12,0],[u+2*v,.46,0],.032,'#b08751');
      });
    }
  }
  if(district){
    section('Freight apron');
    place('Handcart and fruit',-19.85,.51,-30.38,.04,()=>{
      cargo(0,0,0,.81);
      for(const s of [-1,1]){
        rod([s*.25,.16,-.32],[s*.25,1.56,-.56],.044,red);
        rod([s*.25,1.56,-.56],[s*.25,1.58,-.87],.049,iron);
        rod([s*.24,.18,-.44],[s*.39,.18,-.44],.175,iron);
      }
      rod([-.27,1.47,-.54],[.27,1.47,-.54],.057,red);
      for(let j=0;j<10;j++)ball(.5+.13*j,.09,.31+.15*Math.sin(j),.09,'#f19521');
    });
    place('Mooring lines',-19,.51,-27.45,0,()=>{
      for(let j=-1;j<=1;j++){
        pole(j*1.6,.4,0,.113,.84,iron);
        pole(j*1.6,.79,0,.164,.1,iron);
        if(j)for(let k=0;k<6;k++){
          const line=t=>[j*t*1.6,.69-.8*t*(1-t),0];
          rod(line(k/6),line((k+1)/6),.036,'#bd965f');
        }
      }
      for(let k=0;k<4;k++)shape(wheel,-1,.04+.046*k,-.46,.38,.38,.38,'#b59260',
        'plain',new T.Quaternion().setFromAxisAngle(vec(1,0,0),pi/2));
    });
    section('Market goods');
    for(const [i,lane] of [[40.69,1.86],[41.81,-2.74],[42.63,2.13]]){
      trackside('Spilled tulips',i,lane,()=>{
        rod([-.32,.26,0],[.27,.26,0],.226,'#af5030');
        rod([.21,.26,0],[.31,.26,0],.263,'#da7346');
        rod([.31,.26,0],[.32,.26,0],.213,'#442d1c');
        for(let j=0;j<7;j++){
          const x=.44+.24*Math.sin(j),z=(j-3)*.11;
          rod([.26,.092,z*.4],[x,.082,z],.021,green);
          ball(x,.096,z,.078,j%2?'#f8392b':'#fbc534');
        }
      });
    }
    section('Warehouse fittings');
    place('Block and tackle',-14,8.2,-1.7,0,()=>{
      box(0,4.93,0,7.86,.22,.21,wood);
      for(const s of [-1,1]){
        pole(s*.16,3.84,0,.035,2.14,'#916736');
        rod([0,2.77,s*.12],[0,2.77,s*.16],.231,iron);
      }
      rod([-.16,2.82,0],[.16,2.82,0],.15,wood);
      pole(0,2.46,0,.048,.42,iron);
      for(let j=0;j<7;j++){
        const a=j*pi/5;
        rod([.19*Math.sin(a),2.27+.19*Math.cos(a),0],
          [.19*Math.sin(a+.63),2.27+.19*Math.cos(a+.63),0],.047,iron);
      }
    });
    place('Coffee sacks',-17.24,8.2,-3.96,0,()=>{
      for(let i=0;i<5;i++){
        const x=i<3?0:.05,z=i<3?i*.76:.39+(i-3)*.76,y=i<3?.43:1.13;
        ball(x,y,z,.57,'#bd9869',.91,'plaster');
        pole(x,y+.4,z,.15,.24,'#ae805e',cap);
      }
      for(let j=0;j<23;j++)ball(.55+.038*j,.044,1+Math.sin(j)*.42,.042,'#482610',.72);
    });
    section('Wharf neighbourhood');
    // A lower mooring in the foreground keeps the canal visible from the street.
    place('Moored lighter',-3.4,-.54,5.47,0,()=>{
      box(0,.1,0,7.62,.75,2.28,green,'woodPaint',1.7);
      box(0,.51,0,7.64,.1,2.31,wood,'timber',1.6);
      for(const s of [-1,1]){
        box(0,.68,s*1.11,7.64,.29,.12,red);
        for(let j=-3;j<=3;j+=2){
          shape(wheel,j,.39,s*1.24,.34,.34,.34,iron);
          pole(j,.88,s*.97,.076,.57,iron);
        }
      }
      box(-1.68,1.19,0,2.89,1.36,1.93,green,'woodPaint',1.6);
      box(-1.68,1.92,0,3.07,.15,2.08,ivory);
      for(let j=-1;j<=1;j++)windowPane(-1.68+j*.8,1.39,-.98,.65,.64,false);
      cargo(1.87,.12,.58,1.11);
    });
    for(const [i,lane] of [[4.7,3.04],[8.1,-2.61],[12.8,-3],[14.38,-2.57],[24.3,3.15],[41.2,-3.4]]){
      trackside('Quayside shipment',i,lane,()=>{
        cargo(0,0,0,.92);cargo(.17,.95,0,.73);
        for(let j=0;j<9;j++)ball(.56+.31*Math.sin(j),.102,-.54-.1*j,.094,j%2?gold:'#ea7531');
      });
    }
    section('Canal skyline');
    // Set back a second layer of gables behind the low quay.
    terrace(50,62,3.22,pi,3);
    terrace(-72,-29,2.14,pi/2,4);
    for(const [x,z,y] of [[-5.65,-5.7,4.3],[-25,-5.9,4.3],model.abutments?[-4.5,9.95,.65]:[-5,9,.65],[9,16.9,3.91],
        [31,27,3.72],[-30,24.8,3.87],[-36,25,3.87],[17,-41,2.14],[-14,-23,.45],
        [-75,39,4.05],[-75,44,4.05],[-57,14,2.1],[-48,-38,1.34]]){
      if(waterfront&&[31,-30,-36,-14,-75,-57,-48,9,17].includes(x))continue;
      at(y,()=>treeAt(x,z,number++));
    }
  }
  section('Line markers');
  boards('Barge direction',district?-27:-24,.5,district?-27.42:-26.44,-pi/2,'SPRONG',true);
  boards('Pier direction',29,1.2,-30.58,-pi/2,'STEIGER',true);
  boards('Pipe direction',-47.4,4,27.2,pi,'BUIS',true);
  for(const i of [2,3,9,10,12,15,17,18,20,21,23,26,27,28,30,32,35,36,39,42,44,45,47,50,52,53,54]){
    if(district&&i===23)continue;
    const a=road(i-.5).yaw,b=road(i+.5).yaw;
    const sign=Math.sign(Math.sin(b-a));
    trackside('Bend chevrons',i,-sign*(widthAt(i)-.59),()=>{
      box(0,.93,0,1.5,.67,.085,ivory,'chevrons',0,sign<0?pi:0);
      for(const x of [-.52,.52])box(x,.35,0,.075,.7,.08,iron);
    },pi);
  }
  if(model.cityScale<1&&!model.objects){
    // Preserve the static vertex ranges in saved layout 10 projects.
    section('Street clutter');
    // Positions use the same spline coordinates as the kerbs. Keep the centre
    // clear and place each item separately so it can be moved in the tree.
    const cans=[
      [.56,-1.34],[.66,-1.97],[.94,1.66],[3.3,1.37],[5.41,-1.64],[8.52,1.31],
      [10.7,-1.5],[13.46,1.85],[16.51,-1.39],[19.65,1.27],[22.24,-1.72],
      [24.42,-1.46],[27.58,-1.53],[29.24,1.69],[32.26,1.42],[33.65,-1.68],
      [36.28,1.31],[38.58,-1.28],[40.35,-1.47],[43.99,1.48],[47.64,1.48],
      [50.85,-1.56],[52.68,1.43],[54.8,-1.32],[54.86,-1.85]
    ];
    const paint=['#ed3026','#0783b4','#ffc02e','#089569'];
    const silver='#d9dfdf';
    cans.forEach(([s,lane],i)=>{
      const tint=paint[i%paint.length],fallen=i%3!==0;
      trackside('Soda can '+(i+1),s,lane,()=>{
        const point=t=>fallen?[t,.16,0]:[0,.21+t,0];
        const band=(a,b,r,color)=>rod(point(a),point(b),r,color);
        band(-.19,.19,.15,tint);
        band(-.21,-.19,.145,silver);
        band(.19,.21,.145,silver);
        band(-.094,-.054,.154,'#fff6dc');
        band(.082,.102,.154,'#fff6dc');
        band(.21,.217,.092,'#67757b');
        box(...point(.221),fallen?.015:.066,fallen?.066:.015,.114,silver);
      },i*2.39);
    });
    const cone=new T.CylinderGeometry(.24,1,1,10);
    const stripe=new T.CylinderGeometry(.49,.65,1,10,1,true);
    const cones=[[1.38,1.56],[11.3,-1.69],[28.17,1.7],[44.14,-1.53],[46.37,-1.72],[53.21,1.41]];
    cones.forEach(([s,lane],i)=>{
      trackside('Roadworks cone '+(i+1),s,lane,()=>{
        box(0,.046,0,.54,.092,.54,iron);
        pole(0,.36,0,.242,.55,'#ff630d',cone);
        pole(0,.401,0,.25,.112,'#fff6dc',stripe);
      },s);
    });
    cone.dispose();stripe.dispose();
    const parcels=[[4.39,-1.54],[9.46,1.8],[17.31,1.32],[20.82,-1.54],
                   [34.5,-1.74],[37.56,1.58],[49.6,1.68],[55.49,1.57]];
    parcels.forEach(([s,lane],i)=>{
      trackside('Lost parcel '+(i+1),s,lane,()=>{
        box(0,.16,0,.59,.32,.41,'#cd9051');
        box(0,.162,0,.09,.326,.416,'#985626');
        box(.145,.327,.04,.16,.01,.115,'#fff9e6');
      },s*1.7);
    });
  }
  if(kit.fishMarket)buildFishMarket(model,kit,place);
  if(detailed)seatProps(model);
  if(model.cityScale<1){
    scaleDistrict(model);
    surface.rescale(model.cityScale);
    if(model.objects){
      // The game resolves these names through the installed stone library.
      // Only their locations scale with the street, not the physical props.
      const spots=[
        [.56,-.1,'Cola'],[.61,-.58,'Tonic'],[.94,1.66,'Cola'],[1.38,1.56,'Conus'],
        [5.41,-1.64,'Tonic'],[9.46,1.8,'Ball_CB'],[13.46,1.85,'Cola'],
        [17.31,1.32,'Tonic'],[24.42,-1.46,'Cola'],[28.17,1.7,'Conus'],
        [33.65,-1.68,'Tonic'],[38.58,-1.28,'Cola'],[40.35,-1.47,'Ball_CB'],
        [44.14,-1.53,'Conus'],[50.85,-1.56,'Tonic']
      ];
      const counts={};
      if(kit.fishMarket){
        spots[2]=[.53,1.67,'Cola'];
        spots[3]=[1.12,-4.06,'Conus'];
      }
      for(const [s,lane,kind] of spots){
        const p=road(s,lane),x=p.x*model.cityScale,z=p.z*model.cityScale;
        const name=kind+(counts[kind]=(counts[kind]||0)+1);
        const y=model.ground(x,z,p.y*model.cityScale);
        model.objects[name]=kind;
        model.types[name]='Object';
        model.markers[name]=[x,y+objectHeight(kind),z,(s*137.5)%360];
      }
    }
  }
}

// Scale the connected district in one pass so banks, ramps and the two
// warehouse levels still meet. Vehicle and gate offsets are in game units.
export function scaleDistrict(model){
  const scale=model.cityScale;
  for(let i=0;i<model.xyz.length;i++)model.xyz[i]*=scale;
  for(const corner of model.bounds)for(let i=0;i<3;i++)corner[i]*=scale;
  for(const line of model.shortcuts)for(const p of line){p[0]*=scale;p[1]*=scale}
  function place(p,clearance){
    p[0]*=scale;p[2]*=scale;
    p[1]=(p[1]-clearance)*scale+clearance;
  }
  for(const name of model.route)place(model.markers[name],.08);
  place(model.markers.Player,.48);
  for(const [,start] of model.starts)place(start,.48);
  for(const actor of model.shoppers)for(const key of ['x','y','z','dx','dz'])actor[key]*=scale;
}

// Fit feet independently on banked turns. Translate rigid items as a whole
// until the lowest contact point touches the road, keeping their shape.
function seatProps({parts,xyz,ground}){
  function settle(first,count){
    const end=(first+count)*3;
    let bottom=Infinity,gap=Infinity;
    for(let j=first*3+1;j<end;j+=3)bottom=Math.min(bottom,xyz[j]);
    for(let j=first*3;j<end;j+=3){
      const y=xyz[j+1];
      if(y>bottom+.12)continue;
      const h=ground(xyz[j],xyz[j+2],y);
      if(h!==undefined)gap=Math.min(gap,y-h);
    }
    if(isFinite(gap))for(let j=first*3+1;j<end;j+=3)xyz[j]-=gap+.003;
  }
  for(const [name,first,num] of parts){
    if(name==='Loose bricks'){
      for(let j=first;j<first+num;j+=24)settle(j,24);
    }else if(/^(Soda can |Lost parcel|Roadworks cone|Spilled tulips|Quayside shipment|Produce crate|Quay lamp|Canal bicycle|Chicane barrier|Forklift|Coffee shipment|Overturned delivery|Mooring cleat|Quay bollard)| direction$/.test(name)){
      settle(first,num);
    }else if(['Bend chevrons','Tulip stall','Start arch'].includes(name)){
      // The posts are box primitives. Only lower their bottom corners.
      const posts=name==='Start arch'?[0,5]:name==='Tulip stall'?[0,1,2,3]:[1,2];
      for(const post of posts){
        const start=(first+24*post)*3;
        let bottom=Infinity;
        for(let j=start;j<start+72;j+=3)bottom=Math.min(bottom,xyz[j+1]);
        for(let j=start;j<start+72;j+=3){
          if(xyz[j+1]>bottom+(name==='Tulip stall'?.65:.05))continue;
          const h=ground(xyz[j],xyz[j+2],xyz[j+1]);
          if(h!==undefined)xyz[j+1]=h-.008;
        }
      }
      if(name==='Start arch')for(let j=(first+11*24)*3;j<(first+num)*3;j+=3){
        xyz[j+1]+=(ground(xyz[j],xyz[j+2],4)??4)-4;
      }
    }
  }
}
