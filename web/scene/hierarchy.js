import * as T from '../three.module.min.js';

const $=id=>document.getElementById(id);
const tree=$('sceneTree'), search=$('sceneSearch');
const number=n=>n.toLocaleString('en-US');

export function createHierarchy(scene,focus,commit,notice,recordRename,invalidate){
  const bounds=new T.Box3(), box=new T.Box3Helper(bounds,0xffcb58);
  box.material.depthTest=false;
  box.material.transparent=true;
  box.material.opacity=.85;
  box.renderOrder=6;
  const highlight=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
    color:0xffbe40,transparent:true,opacity:.2,depthWrite:false,side:T.DoubleSide,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,forceSinglePass:true
  }));
  highlight.frustumCulled=false;
  highlight.renderOrder=3;
  box.visible=highlight.visible=false;
  scene.add(box,highlight);

  let nodes=[],roots=[],shown=[],parts=[],positions,original,model,labels;
  let active=false,locked=false,cursor=-1,filter=null;
  const selection=new Set(),expanded=new Set(),folded=new Set();

  function load(data,attribute,source,names){
    model=data;positions=attribute.array;original=source;labels=names;
    nodes=data.tree.map(([name,parent],id)=>({name,id,parent,children:[],meshes:[],depth:0}));
    roots=[];
    for(const node of nodes){
      if(node.parent<0)roots.push(node.id);
      else{
        const parent=nodes[node.parent];
        parent.children.push(node.id);
        node.depth=parent.depth+1;
      }
    }
    for(const part of data.parts){
      const leaf=nodes[part[8]];
      leaf.part=part;
      for(let node=leaf;node;node=nodes[node.parent])node.meshes.push(part);
    }
    highlight.geometry.dispose();
    highlight.geometry=new T.BufferGeometry();
    highlight.geometry.setAttribute('position',attribute);
    highlight.geometry.setIndex(new T.BufferAttribute(new Uint32Array(model.triangles.length),1));
    expanded.clear();folded.clear();selection.clear();
    for(const root of roots)expanded.add(root);
    search.value='';filter=null;cursor=roots[0];
    updateSelection();render();tree.scrollTop=0;
  }
  function filtering(){
    const term=search.value.trim().toLowerCase();
    folded.clear();filter=null;
    if(term){
      filter=new Set();
      for(const node of nodes){
        if(!node.name.toLowerCase().includes(term)&&!label(node).toLowerCase().includes(term)&&!('#'+node.id).startsWith(term))continue;
        for(let n=node;n&&!filter.has(n.id);n=nodes[n.parent])filter.add(n.id);
        for(const part of node.meshes){
          for(let n=nodes[part[8]];n&&!filter.has(n.id);n=nodes[n.parent])filter.add(n.id);
        }
      }
    }
    if(!filter&&selection.size&&cursor>=0)reveal(cursor,true);
    else{render();tree.scrollTop=0}
  }
  function isOpen(id){return filter?!folded.has(id):expanded.has(id)}
  function label(node){return labels[node.id]||node.name||'(unnamed)'}
  function expand(id,open){
    if(filter){if(open)folded.delete(id);else folded.add(id)}
    else if(open)expanded.add(id);else expanded.delete(id);
  }
  function render(){
    const rows=document.createDocumentFragment();
    shown=[];
    function append(id){
      if(filter&&!filter.has(id))return;
      const n=nodes[id],group=n.children.length>0,shape=n.part?.[6];
      shown.push(id);
      const row=document.createElement('div');
      row.id='mesh-node-'+id;row.dataset.id=id;
      row.className='node '+(group?'group':shape?'shape':'mesh');
      row.setAttribute('role','treeitem');
      row.setAttribute('aria-level',n.depth+1);
      row.setAttribute('aria-selected',selection.has(id));
      row.style.paddingLeft=(6+Math.min(n.depth,9)*13)+'px';
      if(group)row.setAttribute('aria-expanded',isOpen(id));
      row.title=(group?'Group':shape?'Collision shape':'Mesh')+' · '+n.name+' #'+id;
      for(const [cls,text] of [['symbol',group?(isOpen(id)?'▾':'▸'):shape?'◇':'◆'],['label',label(n)],['id','#'+id]]){
        const span=document.createElement('span');
        span.className=cls;span.textContent=text;row.append(span);
      }
      rows.append(row);
      if(group&&isOpen(id))n.children.forEach(append);
    }
    roots.forEach(append);
    tree.replaceChildren(rows);
    if(!shown.length)tree.textContent='No matches';
    if(!shown.includes(cursor))cursor=shown[0]??-1;
    tree.setAttribute('aria-activedescendant',cursor<0?'':'mesh-node-'+cursor);
    $('treeCount').textContent=number(shown.length)+' / '+number(nodes.length);
  }
  function reveal(id,redraw=false){
    const visible=$('mesh-node-'+id);
    if(filter&&!filter.has(id)){search.value='';filter=null}
    for(let n=nodes[nodes[id].parent];n;n=nodes[n.parent])expand(n.id,true);
    if(!visible||redraw)render();
    else{
      for(const row of tree.querySelectorAll('[aria-selected=true]'))row.setAttribute('aria-selected',false);
      for(const key of selection)$('mesh-node-'+key)?.setAttribute('aria-selected',true);
      tree.setAttribute('aria-activedescendant',visible.id);
    }
    const row=$('mesh-node-'+id);
    if(row){
      const r=row.getBoundingClientRect(),t=tree.getBoundingClientRect();
      if(r.top<t.top||r.bottom>t.bottom)tree.scrollTop+=r.top-t.top-tree.clientHeight/2;
    }
  }
  function select(id,add=false){
    if(!nodes[id])return;
    if(!add)selection.clear();
    if(add&&selection.has(id))selection.delete(id);else selection.add(id);
    cursor=id;updateSelection();reveal(id);
  }
  function clear(){
    selection.clear();updateSelection();render();
  }
  function visibility(){
    invalidate();
    highlight.visible=active&&parts.length>0;
    box.visible=highlight.visible&&!$('showHandles').checked;
    $('meshTools').disabled=locked||!parts.length;
    $('renameNode').disabled=locked||selection.size!==1;
  }
  let selectedVertices=0;
  function updateBounds(){
    selectedVertices=0;
    bounds.makeEmpty();
    const p=new T.Vector3();
    for(const [,first,count] of parts){
      selectedVertices+=count;
      for(let i=first;i<first+count;i++)bounds.expandByPoint(p.fromArray(positions,i*3));
    }
  }
  const projection=new T.Matrix4(),screenPoint=new T.Vector3(),extent=new T.Vector2();
  function screenExtent(camera){
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const center=bounds.getCenter(new T.Vector3()).applyMatrix4(projection);
    extent.set(0,0);
    function include(){
      screenPoint.applyMatrix4(projection);
      if(Math.abs(screenPoint.z)>1)return;
      extent.x=Math.max(extent.x,Math.abs(screenPoint.x-center.x));
      extent.y=Math.max(extent.y,Math.abs(screenPoint.y-center.y));
    }
    // Project the enclosing box for large selections during camera movement.
    if(selectedVertices>8192){
      const {min,max}=bounds;
      for(let i=0;i<8;i++){
        screenPoint.set(i&1?max.x:min.x,i&2?max.y:min.y,i&4?max.z:min.z);
        include();
      }
    }else for(const [,first,count] of parts){
      for(let i=first;i<first+count;i++){
        screenPoint.fromArray(positions,i*3);
        include();
      }
    }
    return extent;
  }
  function updateSelection(){
    // A group and one of its descendants can both be selected.
    const distinct=new Set();
    for(const id of selection)for(const part of nodes[id].meshes)distinct.add(part);
    parts=[...distinct];
    const index=highlight.geometry.index;
    let shapes=0,offset=0;
    for(const [,,,,start,count,shape] of parts){
      if(shape)shapes++;
      for(let i=start*3;i<(start+count)*3;i++)index.array[offset++]=model.triangles[i];
    }
    index.needsUpdate=true;
    highlight.geometry.setDrawRange(0,offset);
    const single=selection.size===1?nodes[[...selection][0]]:null;
    $('changeMesh').reset();
    $('meshSummary').textContent=single?label(single)+'  #'+single.id:selection.size?selection.size+' nodes selected':'Select a group or mesh';
    $('meshSummary').title=single?.name||'';
    $('meshDetails').textContent=selection.size?
      number(parts.length)+(parts.length===1?' mesh':' meshes')+' · '+number(shapes)+' collision · '+number(offset/3)+' triangles':
      'Choose a row or click a surface in the world.';
    $('treeFocus').disabled=!parts.length;
    $('treeParent').disabled=!single||single.parent<0;
    $('treeClear').disabled=!selection.size;
    updateBounds();visibility();
  }
  function goTo(){
    if(parts.length)focus(bounds,parts);
  }
  function selectRow(id,add=false){
    if(!nodes[id])return;
    select(id,add);goTo();
  }
  function handleClick(e){
    const row=e.target.closest('.node');
    if(!row)return;
    const id=Number(row.dataset.id);
    if(e.target.classList.contains('symbol')&&nodes[id].children.length){
      cursor=id;expand(id,!isOpen(id));render();
    }else{
      selectRow(id,e.ctrlKey||e.metaKey);
    }
  }
  tree.onclick=handleClick;
  tree.onkeydown=e=>{
    if(cursor<0)return;
    const n=nodes[cursor],i=shown.indexOf(cursor);
    if(e.key==='ArrowDown'||e.key==='ArrowUp')selectRow(shown[i+(e.key==='ArrowDown'?1:-1)]);
    else if(e.key==='ArrowRight'&&n.children.length){
      if(isOpen(cursor))selectRow(shown[i+1]);else{expand(cursor,true);render()}
    }else if(e.key==='ArrowLeft'){
      if(n.children.length&&isOpen(cursor)){expand(cursor,false);render()}
      else selectRow(n.parent);
    }else if(e.key==='Enter')goTo();
    else if(e.key===' ')selectRow(cursor,e.ctrlKey||e.metaKey);
    else return;
    e.preventDefault();e.stopPropagation();
  };
  search.oninput=filtering;
  search.onkeydown=e=>{
    if(e.key==='ArrowDown'||e.key==='Enter'){
      e.preventDefault();
      const term=search.value.trim().toLowerCase();
      const match=shown.find(id=>label(nodes[id]).toLowerCase()===term||nodes[id].name.toLowerCase()===term||'#'+id===term)
        ??shown.find(id=>label(nodes[id]).toLowerCase().includes(term)||nodes[id].name.toLowerCase().includes(term));
      if(match!==undefined){selectRow(match);tree.focus({preventScroll:true})}
    }
  };
  $('treeClear').onclick=clear;
  $('treeParent').onclick=()=>selectRow(nodes[[...selection][0]].parent);
  $('treeFocus').onclick=goTo;
  $('showHandles').onchange=visibility;
  function rename(id,value){
    if(value)labels[id]=value;else delete labels[id];
    if(filter)filtering();else render();
    updateSelection();
    if(selection.has(id))reveal(id);
  }
  function askRename(){
    if(locked||selection.size!==1)return;
    const node=nodes[[...selection][0]];
    $('renameText').value=label(node);
    $('renameOriginal').textContent='Original name · '+node.name+'  #'+node.id+'. Leave blank to restore it.';
    $('renameDialog').showModal();$('renameText').select();
  }
  $('renameNode').onclick=askRename;
  $('cancelRename').onclick=()=>$('renameDialog').close();
  $('renameForm').onsubmit=e=>{
    e.preventDefault();
    $('renameDialog').close();
    if(locked||selection.size!==1)return;
    const id=[...selection][0],value=$('renameText').value.trim();
    const before=labels[id]||'',after=value===nodes[id].name?'':value;
    if(before===after)return;
    rename(id,after);recordRename({rename:id,before,after});
  };
  function pickNode(id,mode){
    const parent=nodes[nodes[id].parent];
    if(!parent||parent.parent<0||mode==='mesh')return id;
    // Keep a simple render/collision pair together without selecting an entire street.
    const paired=parent.meshes.length===2&&parent.meshes.filter(p=>p[6]).length===1;
    return mode==='group'||paired?parent.id:id;
  }

  function snapshot(){
    if(locked||!parts.length)return null;
    const before=new Map();
    for(const [,first,count] of parts){
      for(let i=first;i<first+count;i++)before.set(i,positions.slice(i*3,i*3+3));
    }
    return before;
  }
  function apply(before,delta,angle=0,scale=1,reset=false,pivot=bounds.getCenter(new T.Vector3())){
    if(!before||locked)return false;
    const p=new T.Vector3(),axis=new T.Vector3(0,1,0);
    const values=new Float32Array(before.size*3);
    let offset=0;
    for(const [i,v] of before){
      const j=i*3;
      if(reset)p.fromArray(original,j);
      else{
        p.fromArray(v);
        if(angle||scale!==1)p.sub(pivot).multiplyScalar(scale).applyAxisAngle(axis,angle).add(pivot);
        p.add(delta);
      }
      const distance=Math.hypot(p.x-original[j],p.y-original[j+1],p.z-original[j+2]);
      if(!Number.isFinite(distance)||distance>12.0001){
        notice('The selection would exceed the 12-unit limit. Try a smaller change.');
        return false;
      }
      p.toArray(values,offset);offset+=3;
    }
    // Only modify the live buffers after every vertex has passed validation.
    commit(before,values);
    return true;
  }
  $('changeMesh').onsubmit=e=>{
    e.preventDefault();
    const delta=new T.Vector3($('moveX').valueAsNumber,$('moveY').valueAsNumber,$('moveZ').valueAsNumber);
    if(apply(snapshot(),delta,T.MathUtils.degToRad($('turnY').valueAsNumber),$('meshScale').valueAsNumber/100)){
      $('changeMesh').reset();
    }
  };
  $('treeReset').onclick=()=>{
    if(apply(snapshot(),null,0,1,true))$('changeMesh').reset();
  };
  return {
    load,select,clear,updateBounds,goTo,rename,askRename,pickNode,bounds,screenExtent,
    contains:id=>parts.some(p=>p[8]===id),
    get editable(){return active&&!locked&&parts.length>0},
    setActive(value){active=value;visibility()},
    setLocked(value){if(value!==locked){locked=value;visibility()}},
    beginMove(){return snapshot()},
    transform(before,pivot,delta,angle,scale){return apply(before,delta,angle,scale,false,pivot)}
  };
}
