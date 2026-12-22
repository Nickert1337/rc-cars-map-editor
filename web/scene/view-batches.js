import * as T from '../three.module.min.js';

// Groups are already sorted by material. Within each material, faces from
// the same part are contiguous. Keep that order so culling never adds draws.
export function viewBatches(geometry,boxes,partIndex,refs=null){
  const n=refs?.length??geometry.index.count;
  const source=refs?Uint32Array.from({length:n},(_,i)=>i):geometry.index.array;
  const output=new T.BufferAttribute(source.slice(),1).setUsage(T.DynamicDrawUsage);
  geometry.setIndex(output);
  const owners=refs||source;
  const runs=boxes.map(()=>[]),stockSpans=refs?boxes.map(()=>[]):null;
  const batches=geometry.groups.map(group=>{
    const spans=[],end=group.start+group.count;
    const batch={group,spans,dirty:false};
    for(let start=group.start;start<end;){
      const id=partIndex[owners[start]];
      let stop=start+3;
      while(stop<end&&partIndex[owners[stop]]===id)stop+=3;
      const span={id,start,stop};
      spans.push(span);
      if(refs)stockSpans[id].push(span);
      runs[id].push(batch);
      start=stop;
    }
    return batch;
  });
  const matrix=new T.Matrix4(),frustum=new T.Frustum();
  const visible=new Uint8Array(boxes.length).fill(1);
  function cull(camera,all=false){
    if(!all){
      camera.updateMatrixWorld();
      matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix);
    }
    for(let i=0;i<boxes.length;i++){
      const show=Number(all||frustum.intersectsBox(boxes[i]));
      if(visible[i]===show)continue;
      visible[i]=show;
      for(const batch of runs[i])batch.dirty=true;
    }
    let upload=false,regroup=false;
    for(const batch of batches){
      if(!batch.dirty)continue;
      batch.dirty=false;
      const {group,spans}=batch;
      let write=group.start;
      for(const {id,start,stop} of spans){
        if(!visible[id])continue;
        output.array.set(source.subarray(start,stop),write);
        write+=stop-start;
      }
      if(Boolean(group.count)!==(write>group.start))regroup=true;
      group.count=write-group.start;
      if(group.count){
        output.addUpdateRange(group.start,group.count);
        upload=true;
      }
    }
    if(regroup){
      geometry.clearGroups();
      for(const {group} of batches)if(group.count)geometry.groups.push(group);
    }
    if(upload)output.needsUpdate=true;
  }
  // Stock tracks duplicate vertices at UV seams. Use these same spans to
  // propagate a sculpt edit to just the affected texture batches.
  function refreshStock(xyz,changed){
    const pos=geometry.attributes.position;
    for(const id of changed){
      for(const {start,stop} of stockSpans[id]){
        for(let i=start;i<stop;i++){
          const j=refs[i]*3;
          pos.setXYZ(i,xyz[j],xyz[j+1],xyz[j+2]);
        }
        pos.addUpdateRange(start*3,(stop-start)*3);
      }
    }
    pos.needsUpdate=true;
  }
  return {cull,refreshStock};
}
