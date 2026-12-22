// Headless City 1 checks. The optional snapshot callback is used by local
// reviews to render both driven laps without exposing test hooks in the editor.
async function districtLaps(snapshot){
  const {makeCity}=await import('./city.js');
  const T=await import('./three.module.min.js');
  const {driver,cityCollision,lapClock,shoppers}=await import('./city-drive.js');
  const m=makeCity('City_1'),s=m.cityScale,probe=cityCollision(m,m.xyz);
  if(m.source!=='City_1-layout-13'||m.route.length!==75||m.shortcuts.length!==6)
    throw Error('Missing district run');
  for(const [name,point] of [...Object.entries(m.markers),...m.starts]){
    const [x,y,z]=point,h=m.ground(x,z,y);
    if(!point.every(Number.isFinite)||!Number.isFinite(h)||probe(x,h,z).hit)
      throw Error('Blocked point '+name);
  }
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),normal=a.clone();
  for(const [name,,,,offset] of m.parts){
    if(!m.roadOffsets.has(offset))continue;
    for(let i=3*offset;i<3*(offset+m.roadSteps*24);i+=3){
      a.fromArray(m.xyz,m.triangles[i]*3);
      b.fromArray(m.xyz,m.triangles[i+1]*3);
      c.fromArray(m.xyz,m.triangles[i+2]*3);
      // The sloping side walls of the pit are deliberately steep.
      if(T.Triangle.getNormal(a,b,c,normal).y<(name.startsWith('Tram depot')?.3:.7))
        throw Error('Road folds over at '+name);
    }
  }
  async function simulate(short){
    const via=m.route.map(n=>new T.Vector3().fromArray(m.markers[n]));
    if(short){
      // Replace the bypass waypoints in reverse order to preserve indices.
      const replace=(i,count,...points)=>via.splice(i,count,...points.map(([x,z,y=4])=>new T.Vector3(x*s,y*s,z*s)));
      replace(66,8,[60,44,1.5],[55.2,47.87,1.5],[48,48,3],[41,48,1.5],[32,48,1.5],[26.5,48,1.5],[24,45,2]);
      replace(49,4,[51,-46,4.6],[59,-46,2.1],[67,-46,4],[75,-46,5]);
      replace(22,4,[-64,-13,-3],[-64,-3,-3],[-64,8,1],[-64,19,5]);
      replace(13,3,[-41.5,-10,5],[-41.5,-20,1],[-40.23,-26,-1.34],[-40.06,-30,-2],[-39.91,-34,-3]);
      replace(6,3,[4,5.49,4],[-2.8,5.49,5.8],[-6,5.49,5.3],[-12,5.49,4]);
      replace(1,2,[24,27],[25.35,18]);
    }
    const line=new T.CatmullRomCurve3(via,true).getSpacedPoints(6500);
    const gates=m.route.filter(n=>m.types[n]==='Gate').map(n=>m.markers[n]);
    const crowd=shoppers(m,m.xyz),car=driver(m,m.xyz,m.markers.Player,crowd),tick=lapClock(gates);
    let pos=0,wet=0,flights=0,wasAir=false,distance=0,next=0;
    const previous=car.position.clone(),contacts=new Set();
    for(let frame=0;frame<8000;frame++){
      const dist=k=>car.position.distanceToSquared(line[k%6500]);
      while(pos<6500&&dist(pos+1)<dist(pos))pos++;
      const goal=line[(pos+19)%6500];
      const delta=Math.atan2(goal.x-car.position.x,goal.z-car.position.z)-car.yaw;
      const steering=-T.MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta))*6,-1,1);
      const hit=car.advance(1/60,car.speed>5.6?0:1,steering);
      const {x,y,z}=car.position;
      const lap=tick(car.position,1/60);
      if(probe(x,y,z).icy)wet++;
      if(!wasAir&&car.airborne)flights++;
      if(hit&&!hit.startsWith('Shopper'))throw Error('Blocked by '+hit+' at '+pos);
      if(hit)contacts.add(hit);
      distance+=previous.distanceTo(car.position);
      previous.copy(car.position);
      if(snapshot&&(distance>=next||(!wasAir&&car.airborne))){
        await snapshot({car,crowd,distance,short,frame});
        next=distance+2.9;
      }
      wasAir=car.airborne;
      if(lap.previous)return {seconds:lap.previous,distance,wet,flights,contacts:[...contacts]};
    }
    throw Error('District lap timed out');
  }
  const safe=await simulate(false),fast=await simulate(true);
  if(safe.wet||safe.flights||!fast.wet||fast.flights!==4||fast.seconds>=safe.seconds)
    throw Error('District routes diverged from design '+JSON.stringify({safe,fast}));
  return {safe,fast};
}
