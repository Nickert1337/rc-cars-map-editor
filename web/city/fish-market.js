import * as T from '../three.module.min.js';
import {randomStream} from './city-art.js';

// Work in the van's frame. Positive Z faces the start line, positive X the bypass.
// All measurements precede the common district scale.
export function buildFishMarket(model,kit,place){
  const {section,box,ball,rod,pole,board,shape}=kit;
  const {xyz,triangles,ground}=model;
  const yaw=-.152,c=Math.cos(yaw),s=Math.sin(yaw),cx=24.77,cz=22.82;
  const X=(x,z)=>cx+x*c+z*s,Z=(x,z)=>cz+z*c-x*s;
  const floor=(x,z)=>ground(X(x,z),Z(x,z),4);
  const rand=randomStream(1657);
  const navy='#113759',blue='#116296',white='#fffcf0',metal='#727778';
  const black='#14191c',oak='#9e7042';
  function item(name,x,y,z,draw,solid=true,angle=0){
    place(name,X(x,z),y,Z(x,z),yaw+angle,draw,solid);
  }
  section('Fish market');

  // Retain a single continuous collision surface. Mark the damp cobbles in
  // the existing strips so the traction change follows terrain edits.
  model.iceFaces=new Set();
  for(const [name,,,,offset] of model.parts){
    if(!/^Canal descent [12]$/.test(name))continue;
    for(let f=offset;f<offset+24*model.roadSteps;f++){
      let x=0,z=0;
      for(let i=f*3;i<f*3+3;i++){
        x+=(xyz[triangles[i]*3]-cx)/3;z+=(xyz[triangles[i]*3+2]-cz)/3;
      }
      const u=x*c-z*s,v=x*s+z*c;
      if(((u+.24*Math.max(0,v-2))/1.12)**2+((v-3)/3.7)**2<1+.2*Math.sin(6*v+u))
        model.iceFaces.add(f);
    }
  }

  // A refrigerated box body on high side rails leaves a clear central tunnel.
  const wheels=[];
  for(const side of [-1,1])for(const z of [-2.27,1.98]){
    const x=side*1.45;
    wheels.push({side,x,z,y:floor(x,z)});
  }
  const base=Math.max(...wheels.map(w=>w.y));
  const tyre=new T.CylinderGeometry(1,1,1,20);
  const axle=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI/2);
  item('Fish delivery van',0,base,0,()=>{
    for(const {side,x,z,y} of wheels){
      const hub=y-base+.732;
      for(const [offset,width,r,tint] of [[0,.5,.75,black],[0,.31,.756,'#262727'],
          [side*.25,.055,.435,metal],[side*.28,.058,.35,'#434744'],[side*.32,.055,.173,white]]){
        shape(tyre,x+offset,hub,z,r,width,r,tint,'plain',axle);
      }
      for(let k=0;k<20;k++){
        const a=(k+.5)*Math.PI/10;
        box(x,hub+.743*Math.cos(a),z+.743*Math.sin(a),.475,.028,.147,'#343738','plain',0,a);
      }
      for(let k=0;k<6;k++){
        const a=k*Math.PI/3,b=hub+.253*Math.cos(a),d=z+.253*Math.sin(a);
        rod([x+side*.3,b,d],[x+side*.332,b,d],.037,white);
      }
      box(x,1.38,z,.43,.75,.9,black);
      box(x,1.05,z+.81,.52,.83,.065,black);
      for(const u of [-.16,0,.16])box(x+u,.97,z+.853,.027,.58,.021,'#464341');
    }
    box(0,1.68,0,3.47,.24,6.26,black);
    box(0,3.32,.82,3.56,3.1,4.91,white,'plaster',3.4);
    box(0,4.9,.82,3.62,.105,4.98,white);
    for(const x of [-1.02,1.02])box(x,1.51,0,.16,.19,6.17,metal);
    for(const z of [-2.65,-1.3,0,1.3,2.77])box(0,1.525,z,3.4,.15,.13,black);
    // Cab, mirrors, running boards and side livery.
    box(0,2.19,-2.62,3.4,1.03,1.98,blue);
    box(0,3.31,-2.52,3.27,1.21,1.74,'#294554','window');
    box(0,3.99,-2.48,3.45,.19,1.99,white);
    box(0,2.05,-3.62,2.2,.43,.13,black);
    for(const side of [-1,1]){
      const x=side*1.79;
      box(x,2.48,.82,.055,.45,4.93,navy);
      box(x,2.84,.82,.055,.11,4.93,blue);
      for(const z of [-1.6,3.23])box(x,3.34,z,.073,3.08,.12,metal);
      for(const z of [-1.74,-3.31])box(side*1.64,3.3,z,.11,1.26,.15,blue);
      box(side*1.62,1.65,-2.58,.41,.13,1.88,metal);
      rod([side*1.61,3.21,-3.23],[side*2,3.21,-3.23],.042,black);
      box(side*2,3.21,-3.24,.23,.49,.14,black);
      box(side*1.31,2.1,-3.61,.48,.31,.09,white);
      // Back doors with rubber seals, locking bars and strap hinges.
      box(side*.87,3.37,3.3,1.74,2.97,.086,black);
      box(side*.87,3.37,3.35,1.65,2.87,.05,white,'plaster',2.92);
      box(side*.87,2.39,3.39,1.65,.43,.04,navy);
      box(side*.87,2.73,3.39,1.65,.09,.04,blue);
      pole(side*.42,3.34,3.47,.037,2.91,metal);
      for(const y of [2.14,3.16,4.52]){
        box(side*.42,y,3.46,.17,.1,.11,metal);
        box(side*1.56,y,3.42,.42,.12,.08,metal);
      }
      box(side*.58,2.97,3.5,.4,.06,.062,black);
      box(side*1.48,1.83,3.36,.51,.5,.16,black);
      for(const [h,tint] of [[1.73,'#b61714'],[1.93,'#ed8622']])
        box(side*1.48,h,3.46,.43,.16,.068,tint);
    }
    box(0,1.56,3.31,3.54,.15,.26,metal);
    box(0,1.9,3.41,.84,.21,.08,'#ffb822');
    for(const x of [-.36,.36])ball(x,1.9,3.459,.022,black);
    for(const side of [-1,1])for(let i=0;i<5;i++)
      box(side*(.76+.18*i),1.565,3.452,.163,.068,.015,i%2?white:'#b61d15');
    board('VIS',-.99,3.86,3.44,1,.54,navy);
    box(1.05,3.83,3.45,1.07,.6,.08,white,'chevrons',0,Math.PI);
  });
  tyre.dispose();

  const stallX=-3.37,stallZ=3.1,deck=floor(stallX,stallZ);
  const body=new T.OctahedronGeometry(1),chip=new T.TetrahedronGeometry(1);
  function fish(x,y,z){
    shape(body,x,y,z,.334,.112,.128,'#dfecf2');
    shape(body,x-.332,y,z,.109,.105,.044,'#486885');
    shape(body,x-.015,y+.057,z,.282,.065,.09,'#385671');
    ball(x+.2,y+.014,z+.059,.024,black);
  }
  item('Herring counter',stallX,deck,stallZ,()=>{
    for(const x of [-1.03,1.03])for(const z of [-2.22,2.22]){
      const foot=floor(stallX+x,stallZ+z)-deck-.02;
      box(x,(foot+3.72)/2,z,.135,3.72-foot,.135,oak,'timber',1.8);
      box(x,foot+.16,z,.17,.34,.17,metal);
    }
    box(0,1.41,0,2.34,.14,4.78,oak,'timber',1.5);
    for(const side of [-1,1]){
      box(side*1.04,1.25,0,.135,.21,4.64,oak,'timber',1.3);
      box(side*1.04,.42,0,.1,.13,4.61,oak,'timber',1.5);
      box(0,3.59,side*2.22,2.58,.16,.13,oak,'timber',1.3);
      for(let j=-5;j<=5;j++){
        const tint=j%2?'#095fb2':white;
        box(j*.27,3.97,side*1.35,.271,.075,2.78,tint,'plain',0,side*.228);
        box(j*.27,3.47,side*2.68,.271,.38,.07,tint);
        ball(j*.27,3.29,side*2.68,.133,tint,.8);
      }
    }
    for(const z of [-1.76,0,1.76]){
      rod([.31,4.29-.232*Math.abs(z),z],[.31,3.24,z],.024,black);
      pole(.31,3.23,z,.23,.17,navy,kit.cap);
      ball(.31,3.15,z,.124,'#ffde87',.8,'glow');
    }
    board('HARING',0,2.81,2.23,2.26,.55,navy);
    for(const z of [-1.32,0,1.32]){
      box(0,1.57,z,1.93,.18,1.18,'#c1dce5');
      for(const side of [-1,1]){
        box(side*.98,1.6,z,.065,.24,1.24,blue);
        box(0,1.6,z+side*.59,1.96,.24,.065,blue);
      }
      for(const x of [-.42,.46])for(const d of [-.32,0,.32])fish(x,1.73,z+d);
    }
  });

  function bin(x,z,rows,angle){
    item('Slatted fish crates',x,floor(x,z),z,()=>{
      for(let i=0;i<rows;i++){
        const y=.64*i;
        box(0,y+.045,0,1.4,.09,1,oak,'timber',1.5);
        for(const side of [-1,1]){
          for(const d of [-1,1])box(.61*side,y+.32,.42*d,.12,.64,.12,oak,'timber',.83);
          for(let k=0;k<3;k++){
            box(0,y+.15+.192*k,.49*side,1.4,.16,.06,oak,'timber',1);
            box(.68*side,y+.15+.192*k,0,.06,.16,.93,oak,'timber',1);
          }
        }
      }
    },true,angle);
  }
  bin(-3.48,6.12,2,-.08);
  bin(-3.72,7.27,1,.07);
  bin(-3.34,-.16,2,.19);
  const bx=-2.44,bz=6.98;
  item('Spilled blue fish tub',bx,floor(bx,bz),bz,()=>{
    box(-.48,.46,0,.08,.92,1.49,blue);
    for(const side of [-1,1]){
      box(0,.46+side*.42,0,1.01,.08,1.49,blue);
      box(0,.46,side*.716,1.01,.9,.07,blue);
      box(.49,.46,side*.716,.09,.96,.1,navy);
      box(.49,.46+side*.42,0,.09,.102,1.49,navy);
    }
    for(let i=-3;i<=3;i++)box(.02,.927,i*.21,1,.044,.035,navy);
  },true,-.32);
  // Tiny chips and the spilled catch are visual detail, never a hard barrier.
  item('Crushed ice and herring',0,0,0,()=>{
    const pack=new T.IcosahedronGeometry(1);
    shape(pack,bx+.23,floor(bx,bz)+.078,bz,.78,.34,.57,'#abcad8');
    pack.dispose();
    const spin=new T.Quaternion(),up=new T.Vector3(0,1,0);
    for(let i=0;i<260;i++){
      const t=rand(),x=-2.18+3.12*t*t,z=6.89-3.49*t*t+(rand()-.5)*(1.08+1.6*t);
      const h=floor(x,z),r=.032+rand()*.092;
      const distance=Math.hypot((x-bx-.23)/.78,(z-bz)/.57);
      const pile=Math.sqrt(Math.max(0,1-distance*distance));
      const y=h+r*.28+pile*.35;
      spin.setFromAxisAngle(up,rand()*6.28);
      shape(chip,x,y,z,r*1.41,r,r,['#97bed4','#d4e5e9','#d6faff'][i%3],'plain',spin);
    }
    fish(-1.77,floor(-1.77,6.51)+.097,6.51);
    fish(-1.03,floor(-1.03,7.12)+.086,7.12);
  },false);
  chip.dispose();body.dispose();
}
