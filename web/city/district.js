import * as T from '../three.module.min.js';
import {roadSurface,scaleDistrict} from './canal.js';
import {buildFishMarket} from './fish-market.js';
import {buildLand} from './city-land.js';
import {objectHeight} from '../drive/street-props.js';

// Layout 13. Plan coordinates are X, Z, level and half width before the
// district scale. Keep straight spans at the shop doors and platform edges.
const points=[
  [24,36,4,5], // 0
  [24,27,4,5], // 1
  [25.35,18,4,4.7], // 2
  [22.3,9.3,4,4.35], // 3
  [14,6,4,4.85], // 4
  [9,6,4,5], // 5
  [3,6,4,5], // 6
  [-4,6,4,5], // 7
  [-11,6,4,5], // 8
  [-18,6,4,5], // 9
  [-26,6,4,4.7], // 10
  [-35.85,3,4.8,4.22], // 11
  [-39,-5,5,4.9], // 12
  [-39,-10,5,5.4], // 13
  [-39,-20,1,5.4], // 14
  [-39,-30,-3,5.4], // 15
  [-39,-36.7,-3,4.65], // 16
  [-42.8,-44,-3,4.3], // 17
  [-54,-47,-3,4], // 18
  [-62,-39,-3,4.35], // 19
  [-64,-31,-3,4.8], // 20
  [-64,-24,-3,5.4], // 21
  [-64,-13,-3,5.4], // 22
  [-64,-3,-3,5.4], // 23
  [-64,8,1,5.4], // 24
  [-64,19,5,5.4], // 25
  [-64,26,5,4.85], // 26
  [-59.6,36,6.25,4.5], // 27
  [-47,37,7.35,4.1], // 28
  [-38,31,8.34,4], // 29
  [-32,23,9.45,3.8], // 30
  [-22,20,10.5,4], // 31
  [-15,14,12.1,4.2], // 32
  [-15,6,12.6,4.2], // 33
  [-15,-4,11.8,4], // 34
  [-12,-15,8.8,4.05], // 35
  [-4,-21,6.4,4], // 36
  [6,-23,5.3,3.85], // 37
  [13,-32,4.7,4], // 38
  [10,-43,3.4,4.25], // 39
  [0,-49,3.2,4.15], // 40
  [-7,-58,4.7,3.85], // 41
  [-4,-68,5.5,4.2], // 42
  [7,-74,4,4.4], // 43
  [19,-70,3.35,4.2], // 44
  [24,-60,2.4,4], // 45
  [28,-51,3.6,4.2], // 46
  [36.8,-46,5,4.6], // 47
  [44,-46,5,6], // 48
  [51,-46,5,6], // 49
  [59,-46,5,6], // 50
  [67,-46,5,6], // 51
  [75,-46,5,6], // 52
  [82.3,-46,5,4.67], // 53
  [91.7,-40.7,3.4,4.4], // 54
  [91,-27,2.2,4], // 55
  [79,-21,1.3,4.25], // 56
  [68,-22,1.4,4.15], // 57
  [58,-20,1.8,4.3], // 58
  [53,-10,3.15,3.95], // 59
  [59,0,4.4,4.1], // 60
  [71,4,5.6,4.2], // 61
  [81,10,5.15,3.75], // 62
  [83,21,3.3,4.1], // 63
  [74,30,1.8,4.3], // 64
  [64,36,1.5,4.2], // 65
  [59,44,1.5,4.5], // 66
  [53,48,1.5,5], // 67
  [48,58,2,4], // 68
  [42,68,4.5,3.95], // 69
  [31,71,5,4.25], // 70
  [22.5,65,3.25,3.88], // 71
  [21.9,57,1.5,3.98], // 72
  [24,47.5,1.5,5], // 73
  [24,41,3.53,5], // 74
];
const sections=[
  [0,'Fish auction','setts'],[4,'Brown cafe','wood'],[8,'Kitchen','concrete'],
  [10,'Courtyard','setts'],[13,'Cycle cellar','stone'],[16,'Service tunnel','tarmac'],
  [20,'Metro platform','concrete'],[23,'Station stairs','steel'],[25,'Rooftop gardens','setts'],
  [31,'Sky bridge','wood'],[35,'Mill race','gravel'],[43,'Bulb fields','setts'],
  [48,'Tram depot','concrete'],[53,'Dry dock','wood'],[58,'Bridge works','gravel'],
  [63,'Packet quay','setts'],[67,'Long way home','setts']
];
const pi=Math.PI,vec=(...a)=>new T.Vector3(...a),clamp=T.MathUtils.clamp;
const cream='#f7e5c4',navy='#143759',iron='#233239',red='#bc4434',gold='#ecaa43',wood='#956035';
const green='#145b51',brick='#a64c32',glass='#789caa',white='#fffcf0',black='#141d22';
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
const inside=(s,a,b)=>s>=a&&s<b;
const run=points.length,steps=24;
const pos=i=>points[(i+run)%run];
// Solve the periodic cubic tangents while locking the straight sections
// to their actual entrance directions.
let directions=points.map(()=>[0,0]);
for(let pass=0;pass<24;pass++)directions=points.map((p,i)=>[0,1].map(k=>{
  if(k===0&&[12,16,20,26,73,0].includes(i)||k===1&&[4,10,47,53].includes(i))return 0;
  return (3*(pos(i+1)[k]-pos(i-1)[k])-directions[(i+run-1)%run][k]-directions[(i+1)%run][k])*.25;
}));
function tangent(i,k){
  if(k<2)return directions[(i+run)%run][k];
  const v=pos(i)[k],before=v-pos(i-1)[k],after=pos(i+1)[k]-v;
  if(k===2&&before*after<=0)return 0;
  return (before+after)/2;
}
function sample(s,k){
  const i=Math.floor(s),t=s-i;
  return pos(i)[k]*(1-t*t*(3-2*t))+pos(i+1)[k]*t*t*(3-2*t)
    +t*(1-t)*((1-t)*tangent(i,k)-t*tangent(i+1,k));
}
function road(s,lane=0){
  const yaw=Math.atan2(sample(s+.001,0)-sample(s-.001,0),sample(s+.001,1)-sample(s-.001,1));
  return {x:sample(s,0)+lane*Math.cos(yaw),z:sample(s,1)-lane*Math.sin(yaw),y:sample(s,2),yaw};
}
function pit(x){
  return 2.92*smooth(49,57,x)*(1-smooth(62,71,x));
}
function profile(s,lane){
  const p=road(s,lane);
  if(inside(s,48,53))return 5-pit(p.x)*(1-smooth(2,3,Math.abs(lane)));
  if(inside(s,13,15)||inside(s,23,25)){
    const stairs=s<15?lane>0:Math.abs(lane)<1.9;
    return p.y+(stairs?.045*Math.sin(12*pi*s):0);
  }
  const ramp=(a,b)=>smooth(a,a+.6,s)*(1-smooth(b-.6,b,s));
  const rough=ramp(.1,4)+ramp(10,12)+ramp(16,20)+ramp(26,32)+ramp(34,47)+ramp(53,66)+ramp(68,72);
  const turn=Math.sin(road(s+.38).yaw-road(s-.38).yaw);
  const ripple=.042*Math.sin(s*9.5+lane*1.3)+.029*Math.cos(lane*2.7-s*6.2);
  const dirt=ramp(35,43)+ramp(58,63);
  const bumps=.12*Math.sin(s*8+lane*.96)+.08*Math.sin(4.3*s-1.6*lane);
  return p.y+rough*(ripple-.112*lane*turn-.006*lane*lane)+dirt*bumps;
}

// The seven beds share a tapered cup with a recessed centre.
function tulipCup(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,-.7,0, -.77,.43,-.77, .77,.55,-.77, .77,.43,.77, -.77,.55,.77, 0,.27,0
  ],3));
  g.setAttribute('uv',new T.Float32BufferAttribute([.5,.5,0,0,1,0,1,1,0,1,.5,.5],2));
  g.setIndex([0,1,2,0,2,3,0,3,4,0,4,1,5,2,1,5,3,2,5,4,3,5,1,4]);
  g.computeVertexNormals();
  return g;
}

export function buildDistrict(model,kit){
  const {section,object,at,box,rod,board,pole,ball,shape,house,treeAt,lamp,boat,
    windowPane,splitStart,shopper,wheel,cube,cap,cone}=kit;
  model.bounds=[[-108,-10,-98],[110,38,96]];
  if(kit.skyline)model.skyline=true;
  model.roadSteps=steps;model.roadOffsets=new Set();
  const surface=roadSurface(model,steps);
  model.ground=surface.sampler();model.roadSampler=surface.sampler;
  const {ground}=model;
  function place(name,x,y,z,yaw,build,solid=true){
    at(y,()=>object(name,x,z,yaw,build,solid));
  }
  function beside(name,s,lane,draw,angle=0,solid=true){
    const p=road(s,lane);
    place(name,p.x,ground(p.x,p.z,p.y)??profile(s,lane),p.z,p.yaw+angle,draw,solid);
  }
  function strip(rows,finish,tile){
    const geometry=new T.BufferGeometry(),v=[],uv=[],tri=[],n=rows[0].length;
    let length=0;
    rows.forEach((row,i)=>{
      if(i)length+=row[n>>1].distanceTo(rows[i-1][n>>1]);
      let u=0;
      row.forEach((p,j)=>{
        if(j)u+=p.distanceTo(row[j-1]);
        v.push(p.x,p.y,p.z);uv.push(u/tile,length/tile);
        const a=i*n+j;
        if(i&&j)tri.push(a-n-1,a-1,a-n,a-n,a-1,a);
      });
    });
    geometry.setAttribute('position',new T.Float32BufferAttribute(v,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setIndex(tri);geometry.computeVertexNormals();
    shape(geometry,0,0,0,1,1,1,white,finish);geometry.dispose();
  }
  // Narrow banks with open sides where a launch or landing joins the road.
  const gateIndices=new Set([0,4,11,18,26,35,47,55,65]);
  const safe=new Map([[1,-2.86],[2,-2.47],[6,1.79],[7,2.46],[8,2.36],
    [13,-2.34],[14,-2.48],[15,-1.34],[22,-1.6],[23,-3.68],[24,-3.55],[25,-3.55],
    [49,-4],[50,-4],[51,-4],[52,-2.75],[67,2.45]]);
  let gate=0,waypoint=0,area=0;
  const route=[];
  for(let i=0;i<run;i++){
    if(i===sections[area+1]?.[0])area++;
    const [start,label,finish]=sections[area];
    if(i===start)section(label);
    const rows=[];
    for(let n=0;n<=steps;n++){
      const s=i+n/steps;
      const row=[];
      for(let j=-6;j<=6;j++){
        const lane=j*sample(s,3)/6,{x,z}=road(s,lane);
        row.push(vec(x,profile(s,lane),z));
      }
      rows.push(row);
    }
    const raised=inside(i,31,35),timber=inside(i,53,58);
    object(i<2?'Canal descent '+(i+1):label+' road '+(i-start+1),0,0,0,()=>{
      strip(rows,finish,finish==='wood'?2.65:finish==='setts'?2.35:3.3);
      for(const side of [0,12]){
        const wall=rows.map(row=>{
          const p=row[side],b=p.clone();
          b.y=raised?p.y-.68:timber?p.y-.48:-6.6;
          return side?[p,b]:[b,p];
        });
        strip(wall,raised||timber?'timber':'masonry',2.45);
      }
      if(raised||timber)strip(rows.map(row=>[12,0].map(j=>row[j].clone().add(vec(0,raised?-.68:-.48,0)))),'timber',2.5);
    });
    model.roadOffsets.add(model.parts.at(-1)[4]);surface.addStrip();
    if(!inside(i,4,10)&&!inside(i,12,26)&&!inside(i,47,53)&&![66,67,72,73].includes(i)){
      object(label+' kerbs',0,0,0,()=>{
        for(const j of [0,12]){
          strip(rows.map(row=>{
            const a=row[j],b=a.clone().lerp(row[j?11:1],.32);
            const c=a.clone().add(vec(0,.15,0)),d=b.clone().add(vec(0,.15,0));
            return j?[b,d,c,a]:[a,c,d,b];
          }),timber||raised?'timber':'concrete',1.45);
        }
      });
    }
    const main=gateIndices.has(i);
    if(main){gate++;waypoint=0}
    const name=main?'cp_'+gate:'cp_'+gate+'_'+(++waypoint);
    model.route.push(name);model.types[name]=main?'Gate':'Waypoint';
    route.push(road(i,safe.get(i)??0));
  }
  for(const [i,p] of route.entries()){
    const a=route[(i+run-1)%run],b=route[(i+1)%run];
    const yaw=i?Math.atan2(b.x-a.x,b.z-a.z):pi;
    model.markers[model.route[i]]=[p.x,ground(p.x,p.z,p.y)+.08,p.z,T.MathUtils.radToDeg(yaw)];
  }
  model.markers.Player=[24,4.48,38,180];model.types.Player='Start';
  model.shortcuts=[
    [[24,33],[24.8,23],[25,17]],[[7,6],[1,5.3],[-9,5.3],[-15,6]],
    [[-39,-6],[-41.5,-12],[-41.5,-30],[-39,-35]],
    [[-64,-9],[-64,19],[-64,25]],[[44,-46],[75,-46]],
    [[56,47],[51,48],[27,48],[24,45]]
  ];
  section('Start and finish');
  place('Start arch',24,4,36,pi,()=>{
    for(const s of [-1,1]){
      box(s*3.98,2,0,.24,4,.35,green);
      for(let j=0;j<4;j++)box(s*3.98,.25+j*.52,0,.26,.23,.37,cream);
    }
    board('AMSTERDAM',0,3.8,0,8.48,1.1,'#18483c');
    splitStart(false);
    for(let i=0;i<32;i++)for(let j=0;j<2;j++)
      box((i-15.5)*.24,.027,j*.24,.24,.02,.24,(i+j)%2?cream:iron);
  });
  buildFishMarket(model,kit,place);
  // Build ramps along either positive or negative X from exact end heights.
  function plank(x1,y1,x2,y2,z,width,finish='timber'){
    const a=Math.atan((y2-y1)/(x2-x1)),q=new T.Quaternion().setFromAxisAngle(vec(0,0,1),a);
    shape(cube,(x1+x2)/2,(y1+y2)/2-.071/Math.cos(a),z,Math.hypot(x2-x1,y2-y1),.142,width,wood,finish,q,1.65);
  }

  section('The brass tap');
  place('Canal pub',-4,4,6,0,()=>{
    for(const side of [-1,1]){
      const z=5.1*side;
      box(0,2.77,z,28,5.6,.24,brick,'brick',2.6);
      box(0,1.1,z-side*.16,28,2.2,.11,wood,'timber',2.3);
      box(0,2.22,z-side*.21,28,.125,.2,wood);
      for(let x=-12;x<=12;x+=4){
        box(x,3.54,z-side*.17,2.7,2.21,.12,white,x%8?'window':'lit');
        box(x,2.43,z-side*.3,3,.12,.43,cream);
        box(x+1.79,2.77,z-side*.25,.2,5.55,.25,wood);
      }
    }
    box(0,5.63,0,28.22,.22,10.5,wood,'timber',2.6);
    for(let x=-13;x<=13;x+=4){
      box(x,5.29,0,.26,.56,10.12,wood,'timber',2);
      rod([x,5.23,0],[x,4.24,0],.025,iron);
      pole(x,4.25,0,.53,.42,green,cone);
      ball(x,4,0,.225,'#ffe9a7',1,'glow');
    }
    for(const x of [-14,14]){
      box(x,4.64,0,.37,1.96,10.35,brick,'brick',2.1);
      for(const side of [-1,1]){
        box(x,1.88,side*4.18,.37,3.76,1.73,brick,'brick',1.8);
        box(x,1.88,side*3.35,.53,3.76,.17,green);
        box(x,1.86,side*3.57,2.1,3.66,.15,green,'woodPaint',1.8);
      }
    }
  });
  place('Cafe entrance',10.34,4,6,pi/2,()=>{
    board('DE MESSING TAP',0,4.46,0,7.05,.99,'#68251f');
    box(0,3.88,.8,8.66,.12,1.8,white,'stripe',0,.19);
    box(0,3.55,1.67,8.65,.34,.08,red);
  });
  place('Oak bar and beer taps',3.3,4,2.07,0,()=>{
    box(0,.92,0,10.28,1.84,1.46,wood,'timber',2.55);
    box(0,1.9,0,10.55,.22,1.82,wood,'wood',2.2);
    rod([-5,.29,1.06],[5,.29,1.06],.069,gold);
    for(const x of [-4,-2,0,2,4]){
      rod([x,.29,1.06],[x,.29,.71],.056,gold);
      box(x,.98,.78,.12,1.74,.12,wood);
      pole(x,2.29,0,.111,.56,green);
      pole(x,2.62,0,.047,.16,green);
      pole(x,2.29,0,.113,.22,cream);
    }
    for(const x of [-.47,0,.47]){
      pole(x,2.42,.49,.08,.91,gold);
      rod([x,2.79,.49],[x,2.79,.15],.064,gold);
      ball(x,2.92,.49,.11,red);
    }
  });
  for(const x of [1.4,3.56,5.72,7.88]){
    place('Pub stool',x,4,3.75,0,()=>{
      pole(0,1.13,0,.5,.21,red);
      pole(0,.56,0,.112,1.1,iron);
      pole(0,.08,0,.48,.16,iron,cap);
      pole(0,1,0,.46,.085,gold);
    });
  }
  for(const [x,z] of [[7.35,9.44],[2.65,10.03],[-1.45,10.05]]){
    place('Cafe table and bentwood chair',x,4,z,0,()=>{
      pole(0,1.43,0,1.06,.14,wood,undefined,'timber');
      pole(0,.73,0,.145,1.44,iron);pole(0,.075,0,.69,.15,iron,cap);
      pole(0,1.74,0,.18,.49,green,cap);
      for(let i=-1;i<=1;i++){
        rod([0,1.86,0],[i*.21,2.25+i*.06,0],.023,green);
        ball(i*.21,2.24+i*.06,0,.121,i?red:gold,1.4);
      }
      for(const a of [-1,1])for(const b of [-1,1])
        box(a*.31+.93,.47,b*.32-.68,.084,.94,.085,wood);
      box(.93,1,-.68,.84,.13,.86,wood,'timber');
      for(const x of [.58,1.28])pole(x,1.48,-1.03,.044,1.16,wood);
      box(.93,1.94,-1.03,.78,.36,.09,wood,'timber');
    });
  }
  place('Kitchen serving hatch',-4,4,6,pi/2,()=>{
    // Local X points towards the bar. A full-height door stays open on the left.
    box(1.83,.63,0,6.14,1.26,.36,wood,'timber',2);
    box(0,4.81,0,10.04,1.55,.36,wood,'timber',2);
    box(3.57,2.65,0,2.89,2.85,.36,wood,'timber',2);
    box(-1.08,2.65,0,.31,2.85,.36,wood,'timber',2);
    box(-4.83,1.98,0,.43,4,.36,green);
    box(-2.93,3.83,0,3.49,.47,.36,green);
    board('KEUKEN',.48,4.63,.24,3.24,.68,'#612619');
    box(.49,1.25,0,3.72,.09,.93,cream);
  });
  object('Serving board launch',0,0,0,()=>{
    plank(3.78,4,-2.62,5.84,5.49,2.95);
    for(const x of [-2.26,-.46,1.34]){
      const h=(3.78-x)*1.84/6.4-.17;
      box(x,4+h/2,5.49,.18,h,2.78,wood,'timber',1.4);
    }
    plank(-3.84,5.39,-5.1,5.39,5.49,3.24);
    plank(-5.1,5.39,-11.67,4,5.49,3.24);
    for(const x of [-4.7,-6.8,-9.6]){
      const h=1.22*Math.min(1,(-11.67-x)/-6.57);
      box(x,4+h/2,5.49,.22,h,2.83,iron,'steel',1.8);
    }
  });
  place('Kitchen counters',-10.6,4,6,0,()=>{
    for(const side of [-1,1]){
      const z=side*4.28;
      box(0,.88,z,10.4,1.76,1.21,cream,'ivory',1.9);
      box(0,1.83,z,10.62,.17,1.38,white,'steel',1.4);
      for(let k=-2;k<=2;k++){
        box(2*k,1.31,z-side*.66,.63,.1,.1,iron);
        pole(2*k,2.16,z,.42,.49,iron);
        pole(2*k,2.43,z,.46,.08,iron);
        pole(2*k,2.53,z,.108,.13,black);
      }
    }
    for(const x of [-4,0,4])box(x,4.81,0,.23,.09,4.1,'#fafce2','glow');
  });
  place('Bottle caps and corks',5.26,4,6,0,()=>{
    for(let i=0;i<16;i++){
      const x=Math.sin(9*i)*2,z=Math.cos(5*i)*1.52;
      if(i%3)pole(x,.034,z,.127,.067,i%2?gold:red);
      else rod([x,.078,z],[x+.26,.078,z+.16],.079,'#ab794b');
    }
  },false);

  section('Bike parking');
  function cycle(name,x,y,z,yaw,colour,fallen=false){
    place(name,x,y,z,yaw,()=>{
      const first=model.xyz.length;
      for(const d of [-.87,.87]){
        shape(wheel,d,.56,0,.53,.53,.65,black);
        for(let i=0;i<5;i++){
          const a=i*pi/5,u=.52*Math.sin(a),v=.52*Math.cos(a);
          rod([d-u,.56-v,0],[d+u,.56+v,0],.014,'#a4a69e');
        }
      }
      const rear=[-.87,.56,0],crank=[-.1,.46,0],seat=[-.3,1.38,0],fork=[.63,1.25,0];
      for(const [a,b] of [[rear,crank],[crank,seat],[rear,seat],[seat,fork],[crank,fork],[fork,[.87,.56,0]],[fork,[.52,1.71,0]]])
        rod(a,b,.042,colour);
      box(-.3,1.48,0,.42,.13,.28,black);
      box(.52,1.71,0,.09,.08,.75,iron);
      box(-.94,1.21,0,.83,.08,.34,iron);
      box(-1.33,.79,0,.11,.15,.13,red);
      if(fallen)for(let i=first;i<model.xyz.length;i+=3){
        const h=model.xyz[i+1]-y,d=model.xyz[i+2]-z;
        model.xyz[i+1]=y+.112+d*.28;
        model.xyz[i+2]=z+h*.74;
      }
    });
  }
  // Twin routes share the descending road. Raised noses are thin enough
  // for the suspension to follow while the rail keeps the two lanes separate.
  function rail(x1,z1,x2,z2,y1,y2,height=1.28){
    const count=Math.ceil(Math.hypot(x1-x2,z1-z2)/2.3);
    for(let i=0;i<=count;i++){
      const t=i/count,h=y1+(y2-y1)*t;
      pole(x1+(x2-x1)*t,h+height/2-.06,z1+(z2-z1)*t,.065,height+.19,iron);
    }
    for(const dy of [.4,height])rod([x1,y1+dy,z1],[x2,y2+dy,z2],.067,iron);
  }
  for(const side of [-1,1]){
    place('Bicycle ramp retaining wall',-39+side*5.58,0,-20,0,()=>{
      box(0,.52,0,.42,8.25,20.2,brick,'masonry',2.45);
      box(0,4.7,0,.55,.18,20.35,cream);
      rail(0,-10,0,10,4.81,4.81);
    });
  }
  function stairRun(name,x,width,s0,tint){
    object(name,0,0,0,()=>{
      for(let j=0;j<24;j++){
        const s=s0+j/12,mid=road(s);
        const next=road(s+1/12),a=Math.atan((mid.y-next.y)/(next.z-mid.z));
        const d=Math.hypot(next.z-mid.z,next.y-mid.y);
        box(x,(next.y+mid.y)/2-.048,(mid.z+next.z)/2,width,.107,d,tint,'steel',.92,a);
        box(x,mid.y+.028,mid.z,width,.072,.097,gold);
      }
    },false);
  }
  stairRun('Cellar stair treads',-41.64,4.96,13,'#858a87');
  object('Bicycle gutter',0,0,0,()=>{
    rail(-39,-10,-39,-30,5,-3);
    for(const x of [-43.76,-43.19])rod([x,5.1,-10],[x,-2.9,-30],.095,iron);
  });
  place('Cycle shelter',-39,-3,-34.2,0,()=>{
    box(0,6.51,-.85,11.44,.37,11.67,brick,'masonry',2.2);
    box(0,6.92,4.88,11.48,.93,.46,green);
    board('FIETSENSTALLING',0,6.91,5.18,7.3,.77,green);
    for(const s of [-1,1]){
      box(s*5.27,3,0,.41,6.57,9.3,brick,'brick',2.3);
      for(const z of [-3.6,.6,3.8])box(s*4.85,3.12,z,.31,6.46,.34,green);
    }
    for(let i=0;i<3;i++)box(0,6.22,i*3-3,3.6,.11,.36,'#ffecac','glow');
  });
  for(const side of [-1,1])for(let i=0;i<5;i++)
    cycle('Parked city bike',-39+side*3.96,-3,-30.37-i*1.27,side*.11,[green,red,navy,black][i%4]);
  place('Plywood bike jump',-40.33,0,-28.3,pi/2,()=>{
    plank(-2.31,-1.9,1.77,-1.18,0,2.38);
    for(const x of [-.6,1.43]){
      const bottom=ground(-40.33,-28.3-x,-2.78);
      const h=-1.9+(x+2.31)*.72/4.08-.14-bottom;
      box(x,bottom+h/2,0,.24,h,2.25,wood,'timber',1.25);
    }
  });
  cycle('Fallen delivery bike',-40.15,-3,-32.62,0,red,true);
  cycle('Canal bicycle',-34.65,5,-7.12,pi/2,navy);
  cycle('Canal bicycle',-43.34,5,-7.12,pi/2,green);
  section('Blue line');
  for(let i=16;i<21;i++){
    object('Subway tunnel '+i,0,0,0,()=>{
      const sides=[[],[]],ceiling=[];
      for(let j=0;j<=steps;j++){
        const a=i+j/steps,w=sample(a,3);
        const top=[];
        for(const [k,lane] of [-w,w].entries()){
          const p=road(a,lane),u=vec(p.x,-3.45,p.z),v=vec(p.x,2.7,p.z);
          sides[k].push(k?[u,v]:[v,u]);top.push(v);
        }
        ceiling.push(top.reverse());
      }
      strip(sides[0],'masonry',2.2);strip(sides[1],'masonry',2.2);
      strip(ceiling,'concrete',1.8);
    });
    for(const j of [.22,.72]){
      const p=road(i+j);
      place('Service arch',p.x,-3,p.z,p.yaw,()=>{
        const w=sample(i+j,3);
        for(const side of [-1,1]){
          box(side*(w-.12),2.74,0,.29,5.62,.26,navy);
          box(side*(w-.3),1.43,0,.12,.43,.28,'#69d6ef','glow');
        }
        box(0,5.46,0,w*2,.32,.28,navy);
        box(0,5.22,0,2.46,.13,.23,'#bcf6fe','glow');
      });
    }
  }
  function carriage(name,x,level,z,length,yaw,tram){
    place(name,x,level,z,yaw,()=>{
      const half=length/2;
      for(const d of [1.73-half,half-1.73]){
        rod([-1.74,.56,d],[1.74,.56,d],.56,black);
        for(const u of [-1.76,1.76])rod([u,.56,d],[u*1.03,.56,d],.26,iron);
      }
      box(0,1.49,0,3.92,1.68,length,cream,'ivory',2.45);
      box(0,1.26,0,4,.83,length+.03,navy);
      box(0,3.29,0,3.84,2.08,length-.06,white,'ivory',2.45);
      box(0,4.44,0,4.09,.29,length+.08,iron);
      for(const side of [-1,1]){
        for(let j=0;j<7;j++){
          const d=(j-3)*length/7,door=j===1||j===5;
          if(door)box(side*2,2.45,d,.14,3.38,length/7-.05,iron);
          box(side*(door?2.08:1.955),3.29,d,.082,1.38,length/7-.23,glass,'window');
          box(side*1.99,2.22,d,.072,.12,length/7,tram?red:gold);
        }
        box(0,3.25,side*half,3.58,1.52,.11,glass,'window');
        for(const u of [-1.43,1.43])box(u,1.57,side*(half+.07),.51,.34,.11,'#ffce79','glow');
      }
      board(tram?'9  DAM':'CENTRAAL',0,4.16,half+.065,2.87,.49,black);
      if(tram){
        rod([0,4.62,-2.4],[0,6.6,-.3],.084,iron);
        rod([0,6.6,-.3],[0,5.71,1.48],.084,iron);
        rod([-1.13,6.6,-.3],[1.13,6.6,-.3],.083,iron);
      }
    });
  }
  place('Station concourse',-64,-3,-13,0,()=>{
    box(0,6.72,-.83,20.41,.4,24.26,iron,'concrete',4);
    box(6.11,-.86,0,9.2,1.55,24,iron,'concrete',3);
    for(const x of [-5.47,10.36]){
      box(x,3.28,-.83,.21,6.73,24.18,brick,'masonry',2);
      box(x+(x<0?.12:-.12),3.24,-.83,.11,5.42,24.12,'#0e7993','woodPaint',1.36);
    }
    for(let j=0;j<9;j++){
      const z=9-j*2.7;
      box(0,6.36,z,19.65,.3,.28,iron);
      for(const x of [-2,2,6])box(x,6.11,z,2.89,.12,.34,'#c7fcff','glow');
      box(4.44,.014,z,.62,.034,2.61,gold);
      for(let k=0;k<6;k++)box(3.92,.025,z+k*.44-1.08,.12,.043,.29,white);
    }
    for(const z of [-7,1]){
      box(-4.42,.84,z,1.22,.18,3.25,wood,'timber',1.8);
      box(-4.97,1.41,z,.15,1.1,3.25,wood,'timber',1.7);
      for(const a of [-1,1])box(-4.44,.4,z+a*1.32,.93,.85,.14,iron);
    }
    shape(cube,0,4.93,2.21,6.58,1.03,.12,white,'sign/M   WATERLOOPLEIN/#143759',
      new T.Quaternion().setFromAxisAngle(vec(0,1,0),pi));
    for(const x of [-2.84,2.84])pole(x,5.94,2.22,.06,1.23,iron);
  });
  carriage('Blue line metro',-56.48,-3.68,-17.8,12.41,0,false);
  carriage('Blue line metro',-56.48,-3.68,-5.11,12.41,0,false);
  stairRun('Escalator steps',-64,4.36,23,iron);
  object('Escalator balustrades',0,0,0,()=>{
    for(const x of [-66.24,-61.76,-69.43,-58.57]){
      const a=Math.atan(8/22);
      box(x,1.6,8,.27,1.59,Math.hypot(22,8),iron,'steel',2,-a);
      rod([x,-1.51,-3],[x,6.49,19],.13,black);
      rod([x,-2,-3],[x,6,19],.046,gold);
    }
    for(const x of [-69.65,-58.35]){
      box(x,.94,8,.25,8.41,22,brick,'masonry',2.5);
      rail(x,-3,x,19,5.15,5.15);
    }
  });

  section('Electric tram works');
  place('Depot shell',62,5,-46,0,()=>{
    for(const z of [-11,7]){
      box(0,5.15,z,36,10.36,.41,brick,'brick',2.24);
      box(0,-2.16,z-2,36,4.35,4,brick,'masonry',2.2);
      for(let x=-15;x<=15;x+=5){
        windowPane(x,6.56,z+(z<0?.29:-.29),3.94,5.21,false);
        box(x,1.79,z+(z<0?.29:-.29),4.56,2.38,.13,green,'woodPaint',1.8);
      }
    }
    for(const s of [-1,1]){
      box(0,11.86,-2+s*5.96,36.57,.29,6.86,red,'tiles',1.64,.414*s);
      box(0,13.69,-2+s*1.41,36.57,.13,3.22,white,'window',2,.414*s);
    }
    for(let i=0;i<7;i++){
      const x=-17.5+i*5.85;
      for(const s of [-1,1]){
        box(x,5.23,-2+s*8.59,.34,10.5,.4,iron);
        rod([x,10.25,-2+s*8.6],[x,14.01,-2],.146,iron);
        rod([x,10.18,-2],[x,12.58,-2+s*3.5],.087,iron);
      }
      box(x,10.24,-2,.26,.24,17.4,iron);
      box(x,9.98,-2,.36,.19,4.38,'#ffecbd','glow');
    }
    box(0,-.17,-8.25,36,.34,4.78,white,'concrete',1.75);
    for(const z of [-9.3,-7.42])box(0,.044,z,35.81,.095,.15,iron);
  });
  for(const x of [50.62,70.26])carriage('Tram to Dam Square',x,5.09,-54.23,11.86,-pi/2,true);
  carriage('Tram over inspection pit',59.49,5.07,-50.34,12.29,0,true);
  place('Remise entrance',44,5,-46,-pi/2,()=>{
    box(0,7.44,0,13.55,3.4,.37,brick,'brick',2);
    board('TRAMREMISE',0,7.19,.25,9.38,1.48,green);
    for(const x of [-6.25,6.25])box(x,3,0,.62,6.22,.7,iron);
  });
  object('Inspection pit',0,0,0,()=>{
    for(const side of [-1,1]){
      for(let x=50;x<70;x++){
        const d=pit(x+.5);
        box(x+.5,5.014,-46+side*3.08,.99,.049,.26,x%2?gold:black);
        if(d>1.3)box(x+.5,5-d+.64,-46+side*2.15,.66,.23,.12,'#ffc763','glow');
      }
      for(const x of [58.41,60.57]){
        box(x,4.91,-48.42,.18,.26,16.7,iron,'steel',.92);
        box(x,5.034,-48.42,.22,.077,16.7,iron);
      }
      box(59.46,4.67,-46+side*2.4,3.66,.51,.42,iron);
    }
    for(let i=0;i<7;i++)box(57.71+i*.56,4.79,-46,.22,.16,4.93,wood,'timber',1.36);
  });
  for(const x of [46.51,73.41]){
    place('Red tool trolley',x,5,-50.51,.18,()=>{
      box(0,1.14,0,2.16,1.69,1.21,red,'redPaint',1.2);
      for(let i=0;i<4;i++)box(0,.78+i*.33,.64,1.72,.071,.11,iron);
      for(const s of [-1,1])for(const u of [-1,1])
        rod([s*.82,.21,u*.37],[s*.82,.21,u*.58],.21,black);
      box(0,2.03,0,2.3,.14,1.33,iron);
    });
  }

  const land=kit.parks?buildLand(model,kit):null;
  section('Port of Amsterdam');
  // The straight line crosses open water twice. Each deck ends in a
  // separate raised lip. Leave the water non-solid below missed jumps.
  if(!land){
    place('Canal water',0,-5.45,0,0,()=>box(0,0,0,204,.05,178,white,'water',5),false);
    place('Harbour water',41,.12,45,0,()=>box(0,0,0,117,.065,76,white,'water',5),false);
    place('Dock basin',64,.05,-12,0,()=>box(0,0,0,72,.067,39,white,'water',5),false);
  }
  for(const [x,z,i,a] of [[42.36,58,1,1.42],[33,39.6,2,.11],[66,51,3,.67],[76,-13,4,1.42],[77,38,5,1.18],[4,32,6,.83]]){
    at(.96,()=>boat(x,z,i,a));
  }
  object('Hinged loading ramp',0,0,0,()=>{
    plank(53.42,1.49,47.78,3.01,48,3.64);
    for(const s of [-1,1]){
      plank(53.42,1.54,47.78,3.06,48+s*1.72,.16,'steel');
      box(48.5,1.3,48+s*1.48,.24,2.79,.24,wood);
      rod([48.5,.76,48+s*1.49],[51.93,1.68,48+s*1.49],.104,iron);
    }
  });
  for(const [x,num] of [[42,1],[32.5,2]]){
    place('Freight barge '+num,x,1.5,48,0,()=>{
      box(0,-.91,0,8.48,1.6,5.14,green,'woodPaint',2);
      box(0,-.11,0,8.6,.22,5.24,wood,'wood',2.3);
      for(const s of [-1,1]){
        box(0,.14,s*2.51,8.63,.37,.22,red);
        for(let i=-3;i<=3;i+=2){
          shape(wheel,i,-.61,s*2.69,.55,.55,.55,iron);
          pole(i,.41,s*2.49,.104,.64,iron);
          pole(i,.76,s*2.49,.163,.08,iron);
        }
      }
      if(num===1){
        plank(-.41,0,-4.32,.89,0,3.83);
        box(-3.76,.29,0,.32,.61,3.54,wood);
      }
      for(const s of [-1,1]){
        box(2.84,.42,s*1.93,.89,.84,.86,wood,'wood',1);
        box(2.84,.62,s*1.93,.92,.09,.91,iron);
      }
    });
  }
  object('Barge landing',0,0,0,()=>{
    plank(28.26,1.513,24.21,1.508,48,4.48);
  });

  // Street scenery is concentrated at the exits of each sector. Reuse
  // facades, streetlights and foliage with their own editable mesh ranges.
  let number=0;
  section('Canal streets');
  function row(x,z,y,yaw,count){
    for(let i=0;i<count;i++){
      const index=number++;
      place('Canal house '+(index+1),x+6.46*i*Math.cos(yaw),y,z-6.46*i*Math.sin(yaw),yaw,()=>{
        box(0,-(y+6)/2,-3,6.44,y+6,6,brick,'masonry',2.6);
        box(0,-.14,.86,6.45,.28,1.76,white,'masonry',1.6);
        house(index);
        if([13,18,23,-31].includes(z)||land&&[33,37,5,46,-8,66].includes(z)){
          for(const y of [2.4,5.54,8.48])for(const x of [-1.4,1.4])
            windowPane(x,y,-6.11,1.21,1.85,false);
          box(0,.35,-6.09,6.42,.71,.21,brick,'masonry',2.2);
        }
      });
    }
    for(const side of [-1,1]){
      const u=side<0?-3.24:(count-1)*6.46+3.24;
      place('Corner windows',x+u*Math.cos(yaw)-3*Math.sin(yaw),y,
        z-u*Math.sin(yaw)-3*Math.cos(yaw),yaw+side*pi/2,()=>{
        for(const y of [1.86,5.13,8.14])for(const x of [-1.46,1.46])
          windowPane(x,y,.032,1.31,1.92,false);
        box(0,3.54,.02,6,.18,.16,cream);
        box(side*2.7,4.52,.04,.14,9.24,.14,iron);
      });
    }
  }
  row(31.8,5,4,-pi/2,5);
  row(16.55,37,4,pi/2,4);
  row(-37,13,4,pi,2);
  row(-47,-17,5,pi/2,3);
  row(-72,23,5,pi/2,4);
  row(-44,46,6,pi,5);
  row(-7,33,5.1,pi,4);
  row(1,-8,5,0,4);
  row(36,-31,3,0,2);
  row(44,23,3.15,-pi/2,3);
  row(58,18,2.41,pi,2);
  row(49,79,3.11,pi,5);
  row(13,66,2.12,pi/2,3);
  for(const [x,z] of [[-15,13],[-15,-1],[-32,23],[-22,20],[-45,36],[-54,36],[-58,32]]){
    const y=ground(x,z,points.slice(26,35).reduce((a,p)=>Math.hypot(x-p[0],z-p[1])<Math.hypot(x-a[0],z-a[1])?p:a)[2]);
    if(y===undefined)continue;
    place('Viaduct pier',x,0,z,0,()=>{
      box(0,(y-6.7)/2,0,2.62,y+5.73,2.45,brick,'masonry',2.43);
      box(0,y-.84,0,3.17,.48,2.9,cream);
    });
  }
  for(const i of [2,3,10,11,26,27,28,29,30,31,32,33,34,35,36,37,42,45,46,54,55,56,57,62,63,64,68,69,70,71]){
    object('Quay rail '+i,0,0,0,()=>{
      for(const side of [-1,1]){
        let last;
        for(let k=0;k<=5;k++){
          const s=i+k/5,lane=side*(sample(s,3)-.19),p=road(s,lane);
          const y=profile(s,lane);
          pole(p.x,y+.56,p.z,.061,1.28,iron);
          if(last)for(const h of [.48,1.16])rod([p.x,y+h,p.z],[last.x,last.y+h,last.z],.059,iron);
          last={...p,y};
        }
      }
    });
  }
  for(const i of [.56,2.37,3.52,10.66,11.62,26.8,27.8,28.7,30.23,31.72,33.2,34.8,36.7,44.7,46.8,54.1,55.58,57.2,64.7,65.8,69.3,70.6,71.72,74.55]){
    const p=road(i,sample(i,3)-.59);
    at(ground(p.x,p.z,p.y),()=>lamp(p.x,p.z,number++));
  }
  for(const i of [2.91,3.66,10.66,11.38,17.2,18.4,19.5,26.96,28.16,30.16,31.77,34.32,36.14,37.83,39.4,41,42.85,44,46,53.79,55.11,57.46,58.74,60.01,62.12,63.84,65.75,68.71,70.15,71.67]){
    const sign=Math.sign(Math.sin(road(i+.55).yaw-road(i-.55).yaw));
    beside('Turn board',i,-sign*(sample(i,3)-.52),()=>{
      box(0,1.07,0,1.55,.72,.092,white,'chevrons',0,sign<0?pi:0);
      for(const u of [-.54,.54])box(u,.31,0,.073,.92,.081,iron);
    },pi);
  }

  section('Mill and tulip fields');
  place('The kingfisher mill',5,1.14,-34,0,()=>{
    box(0,-3.04,0,10.22,7.66,10.6,brick,'masonry',2.25);
    pole(0,5,0,4.23,9.51,brick,cap,'brick');
    pole(0,9.72,0,4.16,.52,green);
    pole(0,12.76,0,3.8,5.74,wood,cap,'woodPaint');
    pole(0,16.76,0,3.46,3.3,green,cone);
    for(let i=0;i<4;i++){
      const a=i*pi/2+.45;
      const arm=(d,k)=>[d*Math.cos(a)-k*Math.sin(a),13.3+d*Math.sin(a)+k*Math.cos(a),4.45];
      rod(arm(0,0),arm(9.4,0),.146,wood);
      rod(arm(3,1.51),arm(9.4,1.51),.056,wood);
      for(let j=3;j<=9.4;j+=.55)rod(arm(j,0),arm(j,1.51),.044,wood);
      shape(cube,...arm(5.5,-.51),7.65,.91,.09,cream,'ivory',
        new T.Quaternion().setFromAxisAngle(vec(0,0,1),a),2);
    }
    rod([0,13.3,0],[0,13.3,4.74],.42,red);
    for(const y of [3.7,7.3,12.34])windowPane(0,y,y<5?4.08:3.34,1.24,2.1,true);
  });
  const bloom=land?tulipCup():null;
  for(const [x,z] of [[-17,-61],[8,-59],[31,-77],[20,-37],[-5,-33],[33,-15],[69,15]]){
    place('Tulip beds',x,land?land.pad(x,z,5,3.5):1.21,z,0,()=>{
      box(0,-3.61,0,10,7.2,7,green,land?'timber':'hedge',1.72);
      for(let i=-2;i<=2;i++){
        box(0,.14,i*1.28,9.68,.37,1.16,green,'hedge',2.2);
        for(let j=-10;j<=10;j++){
          const tint=[red,gold,'#e778aa',cream,'#f3522e'][i+2];
          const y=.47+Math.sin(j)*.077,v=i*1.28+.23*Math.cos(j*2.7);
          if(bloom)shape(bloom,j*.45,y+.07,v,.27,.54,.27,tint);
          else ball(j*.45,y,v,.232,tint,1.55);
        }
      }
    });
  }
  bloom?.dispose();
  for(const i of [3.55,11.44,26.49,28.14,30.77,34.21,36.64,38.17,40.46,42.57,44.82,46.21,56.12,59.81,61.45,63.28,68.35]){
    const p=road(i,-sample(i,3)+.58);
    at(ground(p.x,p.z,p.y),()=>treeAt(p.x,p.z,number++));
  }
  for(const i of [35.44,37.35,39.23,40.66,41.77,43.44,44.68,45.66,46.17]){
    beside('Hay bale slalom',i,(Math.floor(i*2)%2?1:-1)*2.65,()=>{
      for(const x of [-.52,.52]){
        rod([x,.57,-.55],[x,.57,.55],.65,'#bf8738','timber');
        for(const z of [-.38,.38])rod([x,.57,z],[x,.57,z+.076],.67,wood);
      }
    },.18);
  }
  section('Quayside works');
  for(const i of [54.6,55.78,57.3,63.4,64.75,69.84,71.29]){
    const p=road(i,i%2>1?2.54:-2.42);
    at(ground(p.x,p.z,p.y),()=>kit.crate(p.x,p.z,number++));
  }
  for(const [x,z] of [[76,-32],[65,-33],[63,-10],[54,-33]]){
    place('Shipyard cargo',x,land?land.pad(x,z,4.5,3.4):.04,z,.04,()=>{
      box(0,-3,0,8.64,6.21,6.32,brick,'masonry',2.41);
      for(const s of [-1,1]){
        box(0,1.6,s*1.38,7.83,2.95,2.63,s<0?red:green,'woodPaint',1.86);
        for(let j=0;j<20;j++)box(j*.388-3.72,1.64,s*2.72,.091,2.79,.15,iron);
      }
    });
  }
  place('Swing crane',68,land?land.pad(68,22,2.76,2.61):.14,22,0,()=>{
    box(0,-3.2,0,5.52,6.65,5.21,brick,'masonry',2.28);
    pole(0,1,0,2.31,1.8,iron);
    box(0,3.46,0,3.12,3.21,2.97,gold);
    windowPane(0,3.44,1.46,2.45,1.89,false);
    for(const side of [-1,1]){
      rod([side*1.39,4.25,0],[side*.31,11.37,8.4],.24,gold);
      rod([side*1.39,4.25,-1.36],[side*.48,9.56,-2.83],.18,iron);
      rod([side*.48,9.56,-2.83],[side*.31,11.37,8.4],.061,black);
      rod([side*.31,11.37,8.4],[side*.87,7.4,8.4],.047,black);
    }
    box(0,6.51,8.4,2.16,1.84,2.1,wood,'timber',2.1);
  });
  for(const [s,lane] of [[58.33,2.37],[59.49,-2.46],[60.73,2.43],[61.75,-2.54],[62.67,2.63]]){
    beside('Roadworks trestle',s,lane,()=>{
      for(const x of [-.71,.71])for(const a of [-1,1])box(x,.62,a*.21,.122,1.48,.104,wood,'timber',1.21,a*.34);
      for(let i=0;i<7;i++)box(i*.304-.912,1.01,0,.305,.44,.144,i%2?white:red);
    },.19);
  }
  place('Clock tower',34,1.24,59,pi,()=>{
    box(0,-3.6,0,6.45,7.31,6.45,brick,'masonry',2.5);
    box(0,7.3,0,5.7,14.6,5.7,brick,'brick',2.44);
    for(const y of [3.13,7.4,11.8])windowPane(0,y,2.87,1.43,2.68,true);
    for(const y of [1,5,9,13.99,18.3])box(0,y,0,6.22,.42,6.22,cream);
    box(0,16,0,5.47,4.12,5.47,green);
    for(const side of [-1,1]){
      box(0,16,side*2.77,3.22,3.22,.13,white,'clock');
      box(side*2.77,16,0,.13,3.22,3.22,white,'clock');
      for(const y of [3.13,7.4,11.8])box(side*2.89,y,0,.11,2.66,1.43,white,'lit');
    }
    pole(0,20.2,0,3.46,3.63,green,cone);
    ball(0,22.17,0,.41,gold);
  });
  for(const [x,z,y,yaw,word] of [[54.52,44.18,1.5,pi/2,'SPRONG'],[-35.58,-9.41,5,0,'METRO'],[43.55,-49.66,5,-pi/2,'PUT']]){
    place(word+' route sign',x,y,z,yaw,()=>{
      box(0,.91,0,.11,2.01,.12,iron);
      board(word,0,1.74,.13,2.08,.64,red);
    });
  }
  // Backdrops are individual buildings on continuous quays, with the
  // loading doors, trusses and rooflights visible from the racing line.
  section('Harbour workshops');
  function sheds(x,z,y,yaw,count){
    for(let i=0;i<count;i++){
      place('Riverside warehouse',x+11.82*i*Math.cos(yaw),y,z-11.82*i*Math.sin(yaw),yaw,()=>{
        const h=7.6+(i%3)*1.58;
        const tint=[green,navy,red][i%3];
        box(0,-(y+6)/2,-2.14,11.86,y+6,10.18,cream,'masonry',2.45);
        box(0,h/2,-3.6,11.76,h,7.2,brick,'brick',2.35);
        for(const a of [-1,1]){
          shape(cube,a*2.94,h+1.44,-3.56,6.64,.24,7.82,iron,'tiles',
            new T.Quaternion().setFromAxisAngle(vec(0,0,1),-a*.425),1.72);
          for(let j=0;j<4;j++)box(a*(2.94-j*.69),h+j*.61,-3.6,5.9-j*1.38,.61,7.23,tint,'woodPaint',1.88);
          box(4.23*a,1.93,.11,2.44,3.8,.22,tint,'woodPaint',2);
          box(a*2.83,h+.14,.12,5.9,.26,.4,cream);
        }
        box(0,2.16,.11,5.38,4.32,.23,tint,'woodPaint',2.18);
        for(let j=-2;j<=2;j++)windowPane(j*2.21,h-1.6,.15,1.72,2.04,j===1);
        for(const k of [-1,0,1])box(k*2.57,2.15,.26,.12,4.33,.16,iron);
        box(0,4.53,.45,6.11,.22,.85,wood);
      });
    }
  }
  sheds(41,-65,3.6,0,4);
  sheds(100,-53,2.4,-pi/2,5);
  sheds(97,3,1.45,-pi/2,4);
  sheds(86,62,1.48,pi,3);
  sheds(-82,-11,3.1,pi/2,4);
  sheds(-42,-61,2.44,0,2);
  sheds(8,-85,3.6,0,3);
  // Two brick stacks give the tram works a skyline from both directions.
  for(const x of [53,62])place('Brick chimney',x,3.6,-71,0,()=>{
    pole(0,11,0,1.72,22,brick,cap,'brick');
    for(let j=0;j<3;j++)pole(0,21.82-j*.52,0,1.17,.23,j%2?iron:cream);
  });
  for(const i of [27.6,28.5,29.52,30.42,31.42,32.57,33.63,34.4]){
    for(const side of [-1,1]){
      beside('Rooftop flower bed',i,side*(sample(i,3)-.74),()=>{
        box(0,.35,0,.76,1.14,3.84,green,'woodPaint',1.73);
        box(0,.94,0,.86,.14,3.96,wood);
        for(let j=-5;j<=5;j++){
          ball(.14*Math.sin(j),1.21,j*.331,.253,'#406731');
          ball(.14*Math.sin(j),1.52+.08*Math.sin(j*3),j*.331,.179,j%2?red:gold,1.32);
        }
      });
    }
  }
  for(const [x,z] of [[-19,-76],[30,-66],[47,-80],[80,48],[land?-53:-48,land?65:61]]){
    const level=land?land.pad(x,z,3.17,4.67):1.4;
    place('Dutch poplar grove',x,level,z,0,()=>{
      box(0,-3.75,0,6.3,7.55,9.3,red,'masonry',2.3);
      box(0,.04,0,6.34,.12,9.34,green,'hedge',1.83);
    });
    for(const j of [-1,1])at(level+.03,()=>treeAt(x+j, z+j*2.2,number++));
  }
  // Native pedestrians and loose props are independent markers.
  for(const [x,z,dx,dz,y] of [[-23.4,2.79,0,6.27,4],[-61.18,-15.33,0,3.23,-3],
      [-65.91,-8.7,2.6,0,-3],[72.16,-46.42,0,-2.4,5]]){
    at(ground(x,z,y),()=>shopper(x,z,dx,dz,green));
  }
  // Bookmarks use design coordinates. Go to start always follows Player.
  model.openingView=land?'City park':'Brown café';
  model.views=[
    ...land?[
      ['City park',[-56,35,78],[-7,3,14]],
      ['Bandstand',[-44,9,65],[-25,7,56]],
      ['Mill gardens',[-19,15,-26],[4,5,-36]],
      ['Station square',[-49,23,-60],[-44,4,-21]]
    ]:[],
    ['Fish market',[24,5.3,33],[23.36,5.15,21]],
    ['Pub entrance',[18.81,6.17,6.75],[8,6,6]],
    ['Brown café',[7.17,5.17,6.21],[-2,5.47,5.6]],
    ['Kitchen',[-5.31,6.92,5.5],[-10,5.45,6]],
    ['Bicycle ramp',[-37,6.35,-9.41],[-38.8,1.34,-19.44]],
    ['Bike jump',[-41.5,2.18,-21.5],[-40.2,-1.7,-30.33]],
    ['Cycle cellar',[-37.51,-0.47,-27.45],[-39,-1.47,-34]],
    ['Service tunnel',[-46,-1.7,-45.97],[-55,-2.16,-46.45]],
    ['Metro platform',[-64,-1.64,-20],[-64,-1.61,-4]],
    ['Escalator',[-64,-1.8,-9],[-64,0.5,2]],
    ['Roof gardens',[-23.2,12.6,20],[-14.5,13.4,11.3]],
    ['Sky bridge',[-15,13.97,11],[-15,12,-7]],
    ['Windmill',[-7,8.52,-18],[5,7,-30]],
    ['Bulb fields',[-3.4,7.87,-67],[6,5,-69]],
    ['Tram depot',[46,6.19,-46],[57,6.08,-46]],
    ['Inspection pit',[55.51,4.35,-46],[59.43,3.54,-46]],
    ['Outer tram lane',[53,6.06,-42.25],[59,6.45,-45.45]],
    ['Dry dock',[89,4.58,-26],[71,2.1,-21]],
    ['Harbour crane',[78,4.14,27],[63,3.4,33]],
    ['Canal fork',[71.7,7.8,36.73],[48,4.14,44]],
    ['Double barge jump',[51.44,6.33,48.33],[35,1.3,48]],
    ['Finish',[24,5.75,41.82],[24,5.6,34]],
    ['District overview',[0,146,98],[2,0,0]]
  ];
  model.starts=[
    ['Fish market',24,31,4,174],['Brown cafe',8,6,4,-90],['Kitchen',-6.86,8.32,4,-90],
    ['Bicycle ramp',-38,-7,5,180],['Service tunnel',-40,-36,-3,-146],
    ['Metro',-64,-22,-3,0],['Escalator',-64,-6,-3,0],['Sky bridge',-15,13,12.1,180],
    ['Mill',-5,-21,6.4,98],['Remise',45,-46,5,90],['Pit',54,-46,3,90],
    ['Dock',79,-21,1.3,-97],['Barge jump',55,48,1.5,-90],['Finish',24,44,2.6,180]
  ].map(([label,x,z,y,yaw])=>[label,[x,ground(x,z,y)+.48,z,yaw]]);
  model.practice={start:model.starts[12][1]};
  scaleDistrict(model);surface.rescale(model.cityScale);
  const counters={};
  for(const [kind,x,z,y] of [
    ['Cola',24.02,31,4],['Tonic',24.43,30.66,4],['Cola',22.11,31.72,4],['Conus',28.08,26,4],
    ['Cola',6.33,6.14,4],['Tonic',-12.14,6.36,4],['Ball_CB',-25.49,7.91,4],
    ['Cola',-37.54,-28,-2.69],['Tonic',-62.1,-19,-3],['Cola',-65.91,-10,-3],
    ['Conus',51,-42.21,5],['Ball_CB',71,-44.12,5],['Tonic',64,35.88,1.5],
    ['Cola',24.18,43,2.7],['Conus',24.9,39.9,3.77]
  ]){
    const name=kind+(counters[kind]=(counters[kind]||0)+1),a=x*model.cityScale,b=z*model.cityScale;
    model.objects[name]=kind;model.types[name]='Object';
    model.markers[name]=[a,ground(a,b,y*model.cityScale)+objectHeight(kind),b,(z*137.5)%360];
  }
}
