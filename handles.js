import * as T from './three.module.min.js';

// Draw a screen-space selection frame over the world-space bounds. All drag
// calculations use the original pivot and vertices, even after a preview.
export function createHandles(camera,canvas,hierarchy){
  const frame=document.getElementById('frame');
  const label=document.getElementById('frameValue');
  const visible=document.getElementById('showHandles');
  const ray=new T.Raycaster(), point=new T.Vector3(), mouse=new T.Vector2();

  function draw(){
    const bounds=hierarchy.bounds;
    if(!hierarchy.editable||!visible.checked||bounds.isEmpty()){frame.hidden=true;return}
    camera.updateMatrixWorld();
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const center=bounds.getCenter(point).project(camera);
    if(Math.abs(center.z)>1||Math.abs(center.x)>1||Math.abs(center.y)>1){frame.hidden=true;return}
    const x=(1+center.x)*w/2,y=(1-center.y)*h/2;
    const extent=hierarchy.screenExtent(camera);
    let rx=Math.max(50,extent.x*w/2+8),ry=Math.max(38,extent.y*h/2+8);
    // Keep grips reachable when zoomed into a very large selection.
    rx=Math.min(rx,w*.33,Math.max(50,Math.min(x,w-x)-18));
    ry=Math.min(ry,h*.33,Math.max(38,Math.min(y-55,h-y-20)));
    frame.hidden=false;
    Object.assign(frame.style,{left:x-rx+'px',top:y-ry+'px',width:rx*2+'px',height:ry*2+'px'});
  }
  function intersect(e,plane){
    const r=canvas.getBoundingClientRect();
    mouse.set((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height);
    ray.setFromCamera(mouse,camera);
    return ray.ray.intersectPlane(plane,new T.Vector3());
  }
  function begin(e,kind,hit){
    if(!hierarchy.editable)return null;
    camera.updateMatrixWorld();
    const pivot=hierarchy.bounds.getCenter(new T.Vector3()),r=canvas.getBoundingClientRect();
    const p=pivot.clone().project(camera);
    const cx=r.left+(1+p.x)*r.width/2,cy=r.top+(1-p.y)*r.height/2;
    const plane=new T.Plane(new T.Vector3(0,1,0),-(hit?.y??pivot.y));
    const anchor=intersect(e,plane);
    const units=2*Math.abs(pivot.clone().applyMatrix4(camera.matrixWorldInverse).z)*
      Math.tan(T.MathUtils.degToRad(camera.fov/2))/r.height;
    const x=e.clientX,y=e.clientY;
    return {tree:true,kind,x,y,cx,cy,plane,anchor,units,pivot,
      radius:Math.max(1,Math.hypot(x-cx,y-cy)),angle:Math.atan2(y-cy,x-cx)};
  }
  function move(e,d){
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.before&&Math.hypot(dx,dy)<4)return;
    d.before??=hierarchy.beginMove();
    const delta=new T.Vector3();
    let angle=0,scale=1,text;
    if(d.kind==='turn'){
      angle=Math.atan2(e.clientY-d.cy,e.clientX-d.cx)-d.angle;
      angle=Math.atan2(Math.sin(angle),Math.cos(angle));
      if(e.shiftKey)angle=Math.round(angle*12/Math.PI)*Math.PI/12;
      text=T.MathUtils.radToDeg(angle).toFixed(1)+'°';
    }else if(d.kind==='scale'){
      scale=Math.max(.01,Math.hypot(e.clientX-d.cx,e.clientY-d.cy)/d.radius);
      text=(scale*100).toFixed(1)+'%';
    }else if(d.kind==='lift'){
      delta.y=-dy*d.units;
      text='Y '+delta.y.toFixed(2);
    }else{
      const target=intersect(e,d.plane);
      if(target&&d.anchor&&Math.abs(camera.getWorldDirection(point).y)>.12){
        delta.subVectors(target,d.anchor);delta.y=0;
      }else{
        // A ground plane is nearly parallel to a horizontal viewing ray.
        delta.set(dx,0,dy).multiplyScalar(d.units).applyAxisAngle(new T.Vector3(0,1,0),camera.rotation.y);
      }
      text='X '+delta.x.toFixed(2)+'  Z '+(-delta.z).toFixed(2);
    }
    if(hierarchy.transform(d.before,d.pivot,delta,angle,scale))label.textContent=text;
  }
  function end(){label.textContent=''}
  return {draw,begin,move,end};
}
