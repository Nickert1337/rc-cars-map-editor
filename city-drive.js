import * as T from './three.module.min.js';

const vec=(...a)=>new T.Vector3(...a);
const cell=x=>Math.floor(x/2);
const index=(x,z)=>x+z*65536;
const radius=.34;

// Rebuild from the edited vertices on each drive. Multiple heights in a cell
// keep the track under the viaduct separate from the track on top.
export function cityCollision(model,xyz,crowd=null){
  const grid=new Map(),tri=new T.Triangle(),bounds=new T.Box3(),normal=vec();
  const ray=new T.Ray(vec(),vec(0,-1,0)),contact=vec(),indices=model.triangles;
  function read(i){
    tri.a.fromArray(xyz,3*indices[i]);
    tri.b.fromArray(xyz,3*indices[i+1]);
    tri.c.fromArray(xyz,3*indices[i+2]);
  }
  for(const [name,,,solid,offset,count,shape] of model.parts){
    if((!solid&&!shape)||(crowd&&crowd.names.has(name)))continue;
    for(let i=3*offset;i<3*(offset+count);i+=3){
      read(i);
      bounds.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
      const entry={i,name,min:bounds.min.y,max:bounds.max.y,up:tri.getNormal(normal).y};
      bounds.expandByScalar(radius);
      for(let x=cell(bounds.min.x);x<=cell(bounds.max.x);x++)
        for(let z=cell(bounds.min.z);z<=cell(bounds.max.z);z++){
          const key=index(x,z);
          if(!grid.has(key))grid.set(key,[]);
          grid.get(key).push(entry);
        }
    }
  }
  return function probe(x,y,z,air=false){
    const faces=grid.get(index(cell(x),cell(z)))||[];
    ray.origin.set(x,y+.13,z);
    let floor=-Infinity;
    for(const face of faces){
      if(face.up<.76||face.min>ray.origin.y||face.max<y-.34||face.max<=floor)continue;
      read(face.i);
      if(ray.intersectTriangle(tri.a,tri.b,tri.c,true,contact))floor=Math.max(floor,contact.y);
    }
    if(!Number.isFinite(floor)&&!air)return {hit:'Edge of road'};
    const height=air?y:floor;
    bounds.min.set(x-radius,height+.15,z-radius);
    bounds.max.set(x+radius,height+.59,z+radius);
    if(crowd)for(const actor of crowd.actors){
      if(bounds.intersectsBox(actor.bounds))return {hit:actor.name};
    }
    for(const face of faces){
      if(face.min>bounds.max.y||face.max<bounds.min.y)continue;
      read(face.i);
      if(bounds.intersectsTriangle(tri))return {hit:face.name};
    }
    return {floor};
  };
}

// Use a separate pose buffer so animated legs and moving collision boxes
// never change a project or an exported mesh.
export function shoppers(model,xyz){
  const pose=new Float32Array(xyz);
  const actors=model.shoppers.map(actor=>{
    const [name,start,count]=model.parts[actor.part];
    const home=new T.Box3().setFromArray(pose.subarray(start*3,(start+count)*3));
    return {...actor,name,start,count,home,bounds:home.clone()};
  });
  const offset=vec(),names=new Set(actors.map(a=>a.name));
  let time=0;
  function walk(dt){
    time+=dt;
    for(const a of actors){
      const phase=time*(.92+.06*a.part%0.21),t=.5-.5*Math.cos(phase);
      offset.set(a.dx*t,0,a.dz*t);
      a.bounds.copy(a.home).translate(offset);
      const center=(a.home.min.x+a.home.max.x)/2;
      const back=Math.sin(phase)<0;
      const stride=.23*Math.sin(time*10)*Math.sin(phase);
      for(let i=a.start;i<a.start+a.count;i++){
        const j=3*i;
        pose[j]=(back?2*center-xyz[j]:xyz[j])+offset.x;
        pose[j+1]=xyz[j]+.044*Math.abs(stride/.23);
        pose[j+2]=xyz[j+2]+offset.z;
      }
      for(const [first,last,side] of a.legs)for(let i=first*3;i<last*3;i+=3){
        const scale=Math.max(0,1-(xyz[i+1]-a.home.min.y)/.94);
        pose[i]+=side*stride*scale;
        pose[i+1]+=scale*Math.max(0,side*Math.cos(time*10))*.073;
      }
    }
  }
  return {actors,names,pose,walk};
}

// Follow slopes and carry takeoff velocity across a gap. Substeps are shared
// by the lap camera and manual drive so both use the same landing test.
export function suspension(probe){
  let vy=0,airborne=false;
  return function step(x,y,z,dt){
    if(!airborne){
      const next=probe(x,y,z);
      if(!next.hit){
        vy=dt>0?T.MathUtils.clamp((next.floor-y)/dt,-4,4):0;
        return next;
      }
      if(next.hit!=='Edge of road'||vy<.4)return next;
      airborne=true;
    }
    const height=y+vy*dt-4.905*dt*dt;
    vy-=9.81*dt;
    const next=probe(x,height,z,true);
    if(next.hit)return next;
    if(vy<=0&&next.floor>=height-.002){
      airborne=false;vy=0;
      return {floor:next.floor};
    }
    return height<-.13?{hit:'Missed jump. Press R to reset'}:{floor:height,airborne};
  };
}

export function driver(model,xyz,player,crowd=null){
  const probe=cityCollision(model,xyz,crowd),step=suspension(probe);
  const position=vec().fromArray(player);
  let speed=0,angle=T.MathUtils.degToRad(player[3]);
  const start=probe(position.x,position.y-.4,position.z);
  if(start.hit)throw Error('Start blocked by '+start.hit+'. Move Player onto open ground.');
  position.y=start.floor;
  function advance(dt,gas,steer){
    crowd?.walk(dt);
    speed=T.MathUtils.clamp(speed+gas*dt*6,-3.6,9);
    speed*=Math.exp(-dt*(gas ? .43 : 2.9));
    angle-=steer*dt*Math.sign(speed)*Math.min(2.6,Math.abs(speed)*1.6);
    // Small steps stop a fast car crossing a thin fence between frames.
    const steps=Math.max(1,Math.ceil(Math.abs(speed*dt)/.055));
    for(let i=0;i<steps;i++){
      const delta=speed*dt/steps;
      const x=position.x+Math.sin(angle)*delta,z=position.z+Math.cos(angle)*delta;
      const next=step(x,position.y,z,dt/steps);
      if(next.hit){speed=0;return next.hit}
      position.set(x,next.floor,z);
    }
  }
  function view(camera){
    camera.position.copy(position);camera.position.y+=.59;
    camera.rotation.set(-.073,angle+Math.PI,0,'YXZ');
  }
  return {advance,view,position};
}
