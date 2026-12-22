// Editor-only RC dynamics. Distances are measured in scene units.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const tick=1/120;
const wheelbase=.396,trackWidth=.462;
const mounts=[[-1,-1],[-1,1],[1,-1],[1,1]];

export function vehicle(position,yaw,ground,move,crowd,motion){
  let pending=0,speed=0,slip=0,steering=0,spin=0;
  let pitch=0,roll=0,pitchRate=0,rollRate=0,heave=0,springRate=0;
  let airborne=false,airTime=0,lastJump=0,braking=false,elapsed=0,missed=null;
  const wheels=new Float64Array(4);
  let icy=false;

  function suspension(initial=false){
    const dx=Math.sin(yaw),dz=Math.cos(yaw);
    let incline=0,bank=0;
    for(let i=0;i<4;i++){
      const [side,end]=mounts[i],a=end*wheelbase/2,b=side*trackWidth/2;
      const h=ground(position.x+a*dx+b*dz,position.y,position.z+a*dz-b*dx);
      const offset=Number.isFinite(h)?clamp(h-position.y,-.11,.11):0;
      wheels[i]=offset;
      incline+=end*offset;
      bank+=side*offset;
    }
    const slope=Math.atan(incline/(2*wheelbase)),camber=Math.atan(bank/(2*trackWidth));
    if(initial){pitch=slope;roll=camber}
    // Damped body motion over the four contact points. The axles can
    // extend independently as a wheel rolls off a kerb.
    pitchRate+=((slope-pitch)*360-pitchRate*30)*tick;
    rollRate+=((camber-roll)*360-rollRate*30)*tick;
    pitch+=pitchRate*tick;roll+=rollRate*tick;
    for(let i=0;i<4;i++){
      const [side,end]=mounts[i];
      wheels[i]=clamp(wheels[i]-end*pitch*wheelbase/2-side*roll*trackWidth/2,-.045,.045);
    }
  }
  suspension(true);

  function integrate(gas,turn,handbrake){
    crowd?.walk(tick);
    if(missed)return missed;
    steering+=(turn-steering)*(1-Math.exp(-38*tick));
    braking=handbrake||gas*speed<0;
    if(!airborne){
      // Resolve velocity along the chassis and across the tyres. A locked
      // rear axle reduces lateral grip while the car still has momentum.
      const drive=braking?0:gas*6.4;
      const resistance=(handbrake?8:braking?12:gas?0:2.1)*(icy?.42:1);
      speed+=tick*(drive-.43*speed-(Math.abs(speed)>.12?2.8*Math.sin(pitch):0));
      speed=Math.sign(speed)*Math.max(0,Math.abs(speed)-resistance*tick);
      speed=clamp(speed,-3.6,9);
      const change=-steering*clamp(speed*1.6,-2.65,2.65)*(handbrake?1.5:1)*tick;
      yaw+=change;
      const c=Math.cos(change),s=Math.sin(change);
      const grip=handbrake?3:icy?6:44;
      [speed,slip]=[speed*c+slip*s,(slip*c-speed*s)*Math.exp(-grip*tick)];
    }
    const dx=Math.sin(yaw),dz=Math.cos(yaw);
    const vx=speed*dx+slip*dz,vz=speed*dz-slip*dx;
    const steps=Math.max(1,Math.ceil(Math.hypot(vx,vz)*tick/.055));
    let hit;
    for(let i=0;i<steps;i++){
      const dt=tick/steps;
      let x=position.x+vx*dt,z=position.z+vz*dt;
      let next=move(x,position.y,z,dt);
      if(next.hit){
        hit=next.hit;
        if(next.missed)missed=hit;
        // Project a glancing blow onto the wall and recheck the slide.
        // Head-on impacts, corners and pedestrians stop the chassis.
        if(!airborne&&next.wall){
          const {x:nx,z:nz}=next.wall,dot=vx*nx+vz*nz;
          const tx=(vx-nx*dot)*.92,tz=(vz-nz*dot)*.92;
          if(Math.hypot(tx,tz)>.28*Math.hypot(vx,vz)){
            x=position.x+tx*dt;z=position.z+tz*dt;
            next=move(x,position.y,z,dt);
            speed=tx*dx+tz*dz;slip=tx*dz-tz*dx;
          }
        }
        if(next.hit){speed=slip=0;break}
      }
      if(airborne&&!next.airborne){
        lastJump=airTime;springRate=-Math.min(1.7,airTime*2.4);airTime=0;
      }
      airborne=!!next.airborne;
      icy=!!next.icy;
      if(airborne)airTime+=dt;
      position.set(x,next.floor,z);
      spin+=speed*dt/.116;
      if(hit)break;
    }
    motion?.step(tick,position,dx,dz,vx,vz);
    if(airborne){
      pitch=Math.max(-.35,pitch-.62*tick);
      pitchRate=rollRate=0;
      wheels.fill(-.035);
    }else suspension();
    springRate+=(-470*heave-28*springRate)*tick;
    heave+=springRate*tick;
    return hit;
  }
  function advance(dt,gas,turn,handbrake=false){
    // Avoid replaying seconds of stale input when a tab becomes visible.
    pending+=clamp(dt,0,.25);
    let hit;
    elapsed=0;
    while(pending+1e-10>=tick){
      hit=integrate(gas,turn,handbrake)||hit;
      pending-=tick;elapsed+=tick;
    }
    return hit;
  }
  return {advance,position,wheels,get yaw(){return yaw},get speed(){return speed},
    get steering(){return steering},get spin(){return spin},get braking(){return braking},
    get airborne(){return airborne},get airTime(){return airTime},get lastJump(){return lastJump},
    get pitch(){return pitch},get roll(){return roll},get heave(){return heave},get elapsed(){return elapsed}};
}
