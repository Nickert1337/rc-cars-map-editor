import * as T from '../three.module.min.js';

let library;
async function civilians(){
  const response=await fetch('city-people');
  if(!response.ok)throw Error('Local pedestrian models unavailable.');
  const bytes=await response.arrayBuffer(),models={};
  let offset=0;
  for(const name of ['Man','Woman']){
    const parts=models[name]=[];
    for(let i=0;i<2;i++){
      const [count,w,h]=new Uint32Array(bytes,offset,3);
      offset+=12;
      const xyz=new Float32Array(bytes,offset,count*3);offset+=xyz.byteLength;
      const uv=new Float32Array(bytes,offset,count*2);offset+=uv.byteLength;
      const pixels=new Uint8Array(bytes,offset,w*h*4);offset+=pixels.byteLength;
      parts.push({xyz,uv,pixels,w,h});
    }
  }
  return models;
}

// Use the installed bind pose with relaxed shoulders and a short preview stride.
// The game's skeleton and AI remain under RC Cars' control during a race.
export async function peopleView(model){
  library??=civilians().catch(error=>{library=null;throw error});
  const source=await library,mesh=new T.Group();
  const figures=model.shoppers.map(actor=>{
    const group=new T.Group();
    mesh.add(group);
    const parts=source[actor.kind];
    const feet=Math.min(...parts[1].xyz.filter((_,i)=>i%3===1));
    const scale=actor.kind==='Man'?.047:.043;
    const animate=parts.map(({xyz,uv,pixels,w,h},slot)=>{
      const map=new T.DataTexture(pixels,w,h);
      map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
      map.wrapS=map.wrapT=T.RepeatWrapping;
      const geo=new T.BufferGeometry(),pos=new T.BufferAttribute(xyz.slice(),3);
      geo.setAttribute('position',pos);
      geo.setAttribute('uv',new T.BufferAttribute(uv,2));
      const body=new T.Mesh(geo,new T.MeshBasicMaterial({map,side:T.DoubleSide}));
      // Include both ends of a stride even when the bind pose is narrower.
      geo.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),1.45);
      group.add(body);
      return stride=>{
        for(let i=0;i<xyz.length;i+=3){
          let x=xyz[i],y=xyz[i+1],z=xyz[i+2];
          const side=Math.sign(x);
          if(!slot&&Math.abs(x)>3.4&&y>30){
            const angle=1.43*T.MathUtils.smoothstep(Math.abs(x),3.4,6);
            const u=Math.abs(x)-4.5,v=y-34;
            x=side*(4.5+u*Math.cos(angle)+v*Math.sin(angle));
            y=34+v*Math.cos(angle)-u*Math.sin(angle);
            z-=stride*side*Math.max(0,34-y)*.34;
          }else if(slot){
            const reach=Math.max(0,21-y);
            z+=stride*side*reach*.25;
            y+=Math.max(0,-side*stride)*reach*.055;
          }
          pos.setXYZ(i/3,x*scale,(y-feet)*scale,z*scale);
        }
        pos.needsUpdate=true;
      };
    });
    let last;
    return a=>{
      const stride=a.stride||0;
      group.position.set(a.x,a.y,a.z);
      group.rotation.y=Math.atan2(a.dx,a.dz)+(a.back?Math.PI:0);
      if(last===stride)return;
      last=stride;
      for(const pose of animate)pose(stride);
    };
  });
  function update(actors=model.shoppers){figures.forEach((draw,i)=>draw(actors[i]))}
  update();
  return {mesh,update,dispose(){
    mesh.removeFromParent();
    mesh.traverse(obj=>{
      if(!obj.isMesh)return;
      obj.geometry.dispose();obj.material.map.dispose();obj.material.dispose();
    });
  }};
}
